import { lookup } from 'node:dns';
import { Agent } from 'undici';
import ipaddr from 'ipaddr.js';

export function publicAddress(address) {
  return ipaddr.process(address).range() === 'unicast';
}

// Supply the already checked addresses to the connection itself, including after a redirect.
export const publicDispatcher = new Agent({
  connect: {
    lookup(host, opts, callback) {
      lookup(host, { ...opts, all: true }, (error, addresses) => {
        if (error) return callback(error);
        if (
          !addresses.length ||
          addresses.some((entry) => !publicAddress(entry.address))
        ) {
          const blocked = new Error(
            'DNS destination is outside the public network',
          );
          blocked.code = 'BLOCKED_TARGET';
          return callback(blocked);
        }
        if (opts.all) return callback(null, addresses);
        callback(null, addresses[0].address, addresses[0].family);
      });
    },
  },
});
