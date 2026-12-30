import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { protectedProcedure, router } from '../base';
import { getEnv } from '../../env';
import { AtpAgent } from '@atproto/api';
import { uploadImage } from './uploadImage';
import { checkRateLimit } from '../../lib/rateLimit';
import { safeAgentFetch } from '../../lib/safeFetch';

const postContentSchema = z.object({
  text: z.string().min(1).max(3000),
  url: z.string().url(),
  title: z.string().min(1).max(300),
  description: z.string().min(1).max(1000),
  imageUrl: z.string().url(),
});

export const postRouter = router({
  create: protectedProcedure
    .input(postContentSchema)
    .output(
      z.object({
        success: z.literal(true),
        uri: z.string(),
        thumbUploaded: z.boolean(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const env = getEnv();
      const agent = new AtpAgent({
        service: env.BLUESKY_SERVICE_URL,
        fetch: safeAgentFetch,
      });

      if (!ctx.bskySession) {
        throw new TRPCError({
          code: 'UNAUTHORIZED',
          message: 'Bluesky session not found in context',
        });
      }

      const ip = ctx.req.headers.get('x-forwarded-for') ?? 'unknown';
      if (!(await checkRateLimit(`post:${ip}`))) {
        throw new TRPCError({
          code: 'TOO_MANY_REQUESTS',
          message: 'Rate limit exceeded',
        });
      }

      try {
        // resumeSession() is the correct way to restore an existing session —
        // it wires up the Authorization header for all subsequent agent calls.
        // The previous Object.defineProperty approach set the property but did
        // not make the agent actually attach the JWT to outbound requests,
        // causing Bluesky to return "Authentication Required".
        await agent.resumeSession({
          accessJwt: ctx.bskySession.accessJwt,
          refreshJwt: ctx.bskySession.refreshJwt,
          did: ctx.bskySession.did,
          handle: ctx.bskySession.handle,
          active: true,
        });

        const blobRef = await uploadImage(agent, input.imageUrl);

        const record: any = {
          $type: 'app.bsky.feed.post',
          text: input.text,
          createdAt: new Date().toISOString(),
          embed: {
            $type: 'app.bsky.embed.external',
            external: {
              uri: input.url,
              title: input.title,
              description: input.description,
            },
          },
        };

        if (blobRef) {
          record.embed.external.thumb = blobRef;
        }

        const res = await agent.api.com.atproto.repo.createRecord({
          repo: ctx.bskySession.did,
          collection: 'app.bsky.feed.post',
          record,
        });

        return {
          success: true as const,
          uri: res.data.uri,
          thumbUploaded: !!blobRef,
        };
      } catch (error: any) {
        ctx.log.error('Failed to create Bluesky post', {
          message: error?.message,
          status: error?.status,
        });
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: error?.message || 'Failed to create post',
        });
      }
    }),
});
