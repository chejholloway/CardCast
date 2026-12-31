/**
 * Finds the Bluesky account the user is already signed in to on bsky.app, so
 * nobody has to type a password into CardCast.
 *
 * The access token is a full account login. It stays in the background worker:
 * it is never stored, never sent to the popup and never sent to our server.
 */

export type Theme = 'dark' | 'light';

export interface BskyAccount {
  did: string;
  handle: string;
  accessJwt: string;
  pdsUrl: string;
}

interface StoredState {
  theme: Theme;
  /** Null when signed out. The token can be missing or too old to use. */
  account: (Omit<BskyAccount, 'accessJwt'> & { accessJwt?: string }) | null;
}

const BSKY_TABS = 'https://bsky.app/*';
const RENEW_TIMEOUT_MS = 15_000;
const RENEW_POLL_MS = 300;
const TAB_ANSWER_MS = 2000;

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/**
 * Runs inside a bsky.app page, so it can't use anything outside itself.
 * The shape comes from social-app/src/state/persisted/schema.ts.
 */
export const readStoredState = (): StoredState => {
  const state = JSON.parse(localStorage.getItem('BSKY_STORAGE') ?? '{}');
  const did = state.session?.currentAccount?.did;
  const saved = state.session?.accounts?.find(
    (account: { did: string }) => did && account.did === did
  );
  return {
    theme: state.colorMode === 'light' ? 'light' : 'dark',
    account: saved
      ? {
          did: saved.did,
          handle: saved.handle,
          accessJwt: saved.accessJwt,
          pdsUrl: saved.pdsUrl ?? saved.service,
        }
      : null,
  };
};

export const isExpired = (jwt: string, marginMs = 30_000): boolean => {
  try {
    const base64 = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return Date.now() > JSON.parse(atob(base64)).exp * 1000 - marginMs;
  } catch {
    return true;
  }
};

/** Null if the tab is asleep, still loading or gone. */
const readTab = async (tabId: number): Promise<StoredState | null> => {
  try {
    const answer = await Promise.race([
      chrome.scripting.executeScript({
        target: { tabId },
        func: readStoredState,
      }),
      pause(TAB_ANSWER_MS),
    ]);
    return answer?.[0]?.result ?? null;
  } catch {
    return null;
  }
};

/** Signed out counts as ready: waiting longer won't change it. */
const isReady = (state: StoredState | null): state is StoredState =>
  state !== null &&
  (!state.account ||
    (!!state.account.accessJwt && !isExpired(state.account.accessJwt)));

/** Opens bsky.app in a background tab. If the login is old, bsky.app renews it. */
const readBackgroundTab = async (): Promise<StoredState | null> => {
  const tab = await chrome.tabs.create({
    url: 'https://bsky.app/',
    active: false,
  });
  try {
    const deadline = Date.now() + RENEW_TIMEOUT_MS;
    while (Date.now() < deadline) {
      const state = await readTab(tab.id!);
      if (isReady(state)) return state;
      await pause(RENEW_POLL_MS);
    }
    return null;
  } finally {
    await chrome.tabs.remove(tab.id!).catch(() => {});
  }
};

const find = async (): Promise<{
  account: BskyAccount | null;
  theme: Theme;
}> => {
  const tabs = await chrome.tabs.query({ url: BSKY_TABS });

  // Every bsky.app tab shares the same storage, so one answer is enough.
  let state: StoredState | null = null;
  for (const tab of tabs) {
    if (tab.discarded) continue;
    state = await readTab(tab.id!);
    if (state) break;
  }
  if (!isReady(state)) state = await readBackgroundTab();

  return {
    account: (state?.account as BskyAccount | null | undefined) ?? null,
    theme: state?.theme ?? 'dark',
  };
};

let searching: ReturnType<typeof find> | null = null;

/** Calls made at the same time share one search, so only one tab can open. */
export const findBskyAccount = (): ReturnType<typeof find> => {
  searching ??= find().finally(() => {
    searching = null;
  });
  return searching;
};
