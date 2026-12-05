import { isV2exTopic } from './result-identity.mjs';
import { throwIfAborted } from './util.mjs';

export function discussionReader(source, withReplies, getJson) {
  const v2ex =
    isV2exTopic(source) &&
    /^\/t\/(\d+)\/?$/.exec(source.pathname);
  if (v2ex)
    return {
      name: 'v2ex',
      run: async (signal) => {
        const base = 'https://www.v2ex.com/api/';
        const topics = await getJson(
          base + 'topics/show.json?id=' + v2ex[1],
          signal,
        );
        const topic = topics?.[0];
        if (!topic?.title) throw Error('Topic data unavailable');
        const expected = Number.isSafeInteger(topic.replies) && topic.replies >= 0
          ? topic.replies : undefined;
        let replies = [], partialReason;
        if (withReplies && expected !== 0) {
          try {
            const found = await getJson(base + 'replies/show.json?topic_id=' + v2ex[1], signal);
            if (Array.isArray(found)) replies = found;
            else partialReason = 'reply_endpoint_unavailable';
          } catch (error) {
            throwIfAborted(signal);
            if (['ABORTED','BLOCKED_TARGET'].includes(error.code)) throw error;
            // A reply-only fault must not throw away the verified post
            // and start a new round of possibly paid readers.
            partialReason = 'reply_endpoint_unavailable';
          }
        }
        const seen = new Set();
        const messages = [];
        for (const reply of replies) {
          if (typeof reply?.content !== 'string' || !reply.content.trim()) continue;
          const id = (typeof reply.id === 'number' || typeof reply.id === 'string')
            ? String(reply.id) : undefined;
          if (id && seen.has(id)) continue;
          if (id) seen.add(id);
          messages.push(reply.content);
        }
        return {
          extractor: 'v2ex',
          title: topic.title,
          plain: true,
          finalUrl: source.href,
          text: [topic.title, topic.content, ...messages]
            .filter(Boolean)
            .join('\n\n'),
          discussion: {
            ...(expected === undefined ? {} : { expected }),
            returned: messages.length,
            coverage: withReplies
              ? !partialReason && messages.length === expected ? 'complete' : 'partial'
              : 'post_only',
            ...(partialReason ? { partialReason } : {}),
          },
        };
      },
    };
  const reddit =
    /^(?:www\.|old\.)?reddit\.com$/i.test(source.hostname) &&
    /^\/r\/[\w]+\/comments\/[\w]+(?:\/[\w%-]+)?\/?$/.test(source.pathname);
  if (reddit && withReplies)
    return {
      name: 'reddit',
      run: async (signal) => {
        const url = new URL(source);
        url.pathname = url.pathname.replace(/\/$/, '') + '.json';
        url.searchParams.set('limit', '100');
        url.searchParams.set('raw_json', '1');
        const data = await getJson(url.href, signal);
        const post = data?.[0]?.data?.children?.[0]?.data;
        if (!post?.title || !Array.isArray(data?.[1]?.data?.children))
          throw Error('Discussion data unavailable');
        const messages = [],
          stack = [...data[1].data.children].reverse();
        let more = false;
        while (stack.length && messages.length < 150) {
          const row = stack.pop();
          if (row.kind === 'more') {
            more = true;
            continue;
          }
          if (typeof row.data?.body === 'string') messages.push(row.data.body);
          if (Array.isArray(row.data?.replies?.data?.children))
            stack.push(...[...row.data.replies.data.children].reverse());
        }
        return {
          extractor: 'reddit',
          title: post.title,
          text: [post.title, post.selftext, ...messages]
            .filter(Boolean)
            .join('\n\n'),
          plain: true,
          finalUrl: source.href,
          discussion: {
            expected: post.num_comments,
            returned: messages.length,
            coverage:
              more || stack.length || messages.length !== post.num_comments
                ? 'partial'
                : 'complete',
          },
        };
      },
    };
}
