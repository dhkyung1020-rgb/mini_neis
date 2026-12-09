import { h } from './dom.js';
import { countBytes, byteLevel } from '../core/bytes.js';

/** 실타래 모양 바이트 게이지. update(text) 로 갱신 */
export function createSpool({ limit, rule, label = '바이트' } = {}) {
  const thread = h('span.spool-thread');
  const text = h('span.spool-text.num');
  const el = h('span.spool', { role: 'meter', 'aria-label': label, 'aria-valuemin': 0 },
    h('span.spool-body', { 'aria-hidden': 'true' }, h('span.spool-core', {}, thread)),
    text);

  function update(value, nextLimit = limit) {
    limit = nextLimit;
    const bytes = countBytes(value, rule);
    const level = byteLevel(bytes, limit);
    const pct = limit ? Math.min(100, (bytes / limit) * 100) : 0;
    el.style.setProperty('--fill', pct + '%');
    el.dataset.level = level;
    el.setAttribute('aria-valuenow', bytes);
    el.setAttribute('aria-valuemax', limit || 0);
    const over = level === 'over' ? ` · ${bytes - limit} 초과` : '';
    text.textContent = limit ? `${bytes.toLocaleString()} / ${limit.toLocaleString()}${over}` : `${bytes.toLocaleString()} 바이트`;
    el.setAttribute('aria-valuetext', text.textContent + ' 바이트');
    return bytes;
  }

  return { el, update };
}
