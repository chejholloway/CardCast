import { beforeEach, describe, expect, it, vi } from 'vitest';
import { findBskyAccount, isExpired, readStoredState } from './bskyAccount';

const did = 'did:plc:che';

const token = (secondsFromNow: number) =>
  `x.${btoa(JSON.stringify({ exp: Date.now() / 1000 + secondsFromNow }))}.x`;

/** The same shape bsky.app saves. */
const signedIn = (accessJwt?: string) => ({
  colorMode: 'light',
  session: {
    currentAccount: { did },
    accounts: [
      { did: 'did:plc:other', handle: 'other.test', service: 'https://a.test' },
      {
        did,
        handle: 'che.test',
        service: 'https://bsky.social/',
        pdsUrl: 'https://pds.test/',
        accessJwt,
        refreshJwt: 'never-read-this',
      },
    ],
  },
});

const save = (state: unknown) =>
  localStorage.setItem('BSKY_STORAGE', JSON.stringify(state));

const query = vi.fn();
const create = vi.fn();
const remove = vi.fn();
const executeScript = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  query.mockResolvedValue([{ id: 1 }]);
  create.mockResolvedValue({ id: 9 });
  remove.mockResolvedValue(undefined);
  executeScript.mockImplementation(async ({ func }) => [{ result: func() }]);
  Object.assign(chrome, {
    tabs: { query, create, remove },
    scripting: { executeScript },
  });
});

describe('readStoredState', () => {
  it('finds the current account and leaves the refresh token alone', () => {
    save(signedIn('jwt'));
    expect(readStoredState()).toEqual({
      theme: 'light',
      account: {
        did,
        handle: 'che.test',
        accessJwt: 'jwt',
        pdsUrl: 'https://pds.test/',
      },
    });
  });

  it('reports nobody when signed out or never visited', () => {
    expect(readStoredState().account).toBeNull();
    save({ session: { accounts: signedIn().session.accounts } });
    expect(readStoredState().account).toBeNull();
  });
});

describe('isExpired', () => {
  it('reads the expiry date and treats nonsense as expired', () => {
    expect(isExpired(token(600))).toBe(false);
    expect(isExpired(token(-1))).toBe(true);
    expect(isExpired('nonsense')).toBe(true);
  });
});

describe('findBskyAccount', () => {
  it('uses an open bsky.app tab without opening another', async () => {
    save(signedIn(token(600)));
    const { account, theme } = await findBskyAccount();
    expect(account?.handle).toBe('che.test');
    expect(theme).toBe('light');
    expect(create).not.toHaveBeenCalled();
  });

  it('opens one background tab when none is open, then closes it', async () => {
    query.mockResolvedValue([]);
    save(signedIn(token(600)));
    const [first, second] = await Promise.all([
      findBskyAccount(),
      findBskyAccount(),
    ]);
    expect(first.account?.did).toBe(did);
    expect(second).toEqual(first);
    expect(create).toHaveBeenCalledOnce();
    expect(create).toHaveBeenCalledWith({
      url: 'https://bsky.app/',
      active: false,
    });
    expect(remove).toHaveBeenCalledWith(9);
  });

  it('waits for bsky.app to renew an old login', async () => {
    save(signedIn(token(-60)));
    create.mockImplementation(async () => {
      setTimeout(() => save(signedIn(token(600))), 100);
      return { id: 9 };
    });
    const { account } = await findBskyAccount();
    expect(isExpired(account!.accessJwt)).toBe(false);
    expect(remove).toHaveBeenCalledWith(9);
  });

  it('answers right away when signed out', async () => {
    save({ session: { accounts: [] } });
    await expect(findBskyAccount()).resolves.toEqual({
      account: null,
      theme: 'dark',
    });
    expect(create).not.toHaveBeenCalled();
  });
});
