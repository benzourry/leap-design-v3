import { domainBase, domainRegex } from './constant.service';

export function getRuntimePath(): string {
  if (window.location.host.indexOf(domainBase) > -1) {
    return 'path:' + window.location.host.match(domainRegex)[1];
  }
  return 'domain:' + window.location.hostname;
}
