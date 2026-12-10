window.__ModuleLoader__.load({
  id: 'dsh-openrouter-quota',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const NS = 'openrouterQuota';
    const SNAPSHOT_URL = '/__dsh-openrouter-quota/snapshot';
    const POLL_MS = 30000;

    const dicts = {
      en: {
        'title': 'OpenRouter — free requests',
        'limit': 'Daily limit',
        'used': 'Used',
        'remaining': 'Remaining',
        'resetAt': 'Quota reset',
        'untilReset': 'Time left',
        'updatedAt': 'Last updated',
        'never': '—',
        'stale': 'Data may be outdated',
        'err.no-key': 'No API key configured for this provider',
        'err.auth': 'OpenRouter rejected the API key',
        'err.http-429': 'OpenRouter rate-limited the quota request',
        'err.network': 'Quota service unreachable',
        'err.no-data': 'OpenRouter returned no free-quota data for this key',
        'err.bad-response': 'Unexpected answer from OpenRouter',
        'err.other': 'Could not read the quota',
        'aria': 'OpenRouter free requests: {remaining} of {limit} left. Activate to refresh.',
        'untilResetValue': '{h} h {m} min',
        'clickRefresh': 'Click to refresh',
      },
      ru: {
        'title': 'OpenRouter — бесплатные запросы',
        'limit': 'Суточный лимит',
        'used': 'Использовано',
        'remaining': 'Осталось',
        'resetAt': 'Сброс квоты',
        'untilReset': 'До сброса',
        'updatedAt': 'Последнее обновление',
        'never': '—',
        'stale': 'Данные могли устареть',
        'err.no-key': 'Для этого провайдера не настроен API-ключ',
        'err.auth': 'OpenRouter отклонил API-ключ',
        'err.http-429': 'OpenRouter ограничил частоту запросов квоты',
        'err.network': 'Служба квоты недоступна',
        'err.no-data': 'OpenRouter не вернул данные бесплатной квоты для этого ключа',
        'err.bad-response': 'Неожиданный ответ OpenRouter',
        'err.other': 'Не удалось прочитать квоту',
        'aria': 'OpenRouter — бесплатные запросы: осталось {remaining} из {limit}. Нажмите, чтобы обновить.',
        'untilResetValue': '{h} ч {m} мин',
        'clickRefresh': 'Нажмите, чтобы обновить',
      },
      zh: {
        'title': 'OpenRouter — 免费请求',
        'limit': '每日上限',
        'used': '已使用',
        'remaining': '剩余',
        'resetAt': '配额重置',
        'untilReset': '距重置',
        'updatedAt': '最后更新',
        'never': '—',
        'stale': '数据可能已过期',
        'err.no-key': '此供应商未配置 API 密钥',
        'err.auth': 'OpenRouter 拒绝了 API 密钥',
        'err.http-429': 'OpenRouter 限制了配额请求频率',
        'err.network': '配额服务不可用',
        'err.no-data': 'OpenRouter 未为此密钥返回免费配额数据',
        'err.bad-response': 'OpenRouter 返回了意外响应',
        'err.other': '无法读取配额',
        'aria': 'OpenRouter 免费请求：剩余 {remaining} / {limit}。点击刷新。',
        'untilResetValue': '{h} 小时 {m} 分钟',
        'clickRefresh': '点击刷新',
      },
    };

    function isPlainObject(value) {
      return typeof value === 'object' && value !== null && !Array.isArray(value);
    }

    function firstSelection(candidates) {
      for (const candidate of Array.isArray(candidates) ? candidates : []) {
        if (!isPlainObject(candidate)) continue;
        const provider = typeof candidate.provider === 'string' ? candidate.provider.trim() : '';
        const model = typeof candidate.model === 'string' ? candidate.model.trim() : '';
        if (provider === '' || model === '') continue;
        return { provider: provider, model: model };
      }
      return null;
    }

    function nextUtcMidnight(now) {
      return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0, 0);
    }

    function pad2(n) {
      return String(n).padStart(2, '0');
    }

    function formatUntilReset(t, now) {
      const ms = Math.max(0, nextUtcMidnight(now) - now.getTime());
      const hours = Math.floor(ms / 3600000);
      const minutes = Math.floor(ms / 60000) % 60;
      return t('untilResetValue', { h: pad2(hours), m: pad2(minutes) });
    }

    function stateOf(snapshot) {
      if (
        !isPlainObject(snapshot)
        || typeof snapshot.remaining !== 'number'
        || typeof snapshot.limit !== 'number'
        || !(snapshot.limit > 0)
      ) return 'unknown';
      const ratio = snapshot.remaining / snapshot.limit;
      if (ratio > 0.25) return 'ok';
      if (ratio >= 0.1) return 'warn';
      return 'low';
    }

    const STATE_COLOR = {
      ok: 'var(--dsw-alias-state-success-primary)',
      warn: 'var(--dsw-alias-state-warn-primary)',
      low: 'var(--dsw-alias-state-error-primary)',
      unknown: 'var(--dsw-alias-state-idle-primary)',
    };

    async function readSnapshot(provider, refresh, signal) {
      const url = SNAPSHOT_URL + '?provider=' + encodeURIComponent(provider) + (refresh ? '&refresh=1' : '');
      const response = await fetch(url, {
        method: 'GET',
        cache: 'no-store',
        headers: { accept: 'application/json' },
        signal: signal,
      });
      if (!response.ok) throw new Error('snapshot http ' + response.status);
      const body = await response.json();
      return isPlainObject(body) ? body : null;
    }

    function errorText(t, kind) {
      if (typeof kind !== 'string' || kind === '') return null;
      const specific = t('err.' + kind);
      return specific === 'err.' + kind ? t('err.other') : specific;
    }

    /* Last confirmed OpenRouter snapshot per provider route, kept across
       provider switches within the page session so switching back paints the
       numbers at once instead of popping in after the next round-trip. */
    const lastByProvider = new Map();
    const EMPTY_SNAPSHOT = {
      openrouter: true, provider: null,
      used: null, limit: null, remaining: null,
      fetchedAt: null, stale: false, error: null,
    };
    const TIP_ID = 'dsh-openrouter-quota-tip';

    /* ------------------------------------------------------------------ component */

    function QuotaIndicator(props) {
      const t = props.t;
      const sessionId = props.sessionId;
      const useProjection = props.useProjection;
      const resolveDirectory = props.resolveDirectory;

      const directory = (() => {
        if (typeof resolveDirectory !== 'function' || sessionId === undefined || sessionId === null) return null;
        try {
          const found = resolveDirectory(sessionId);
          return found === undefined ? null : found;
        } catch (error) {
          return null;
        }
      })();
      const directoryStore =
        directory !== null && directory.store !== null && directory.store !== undefined
          && typeof directory.store.getSnapshot === 'function'
          ? directory.store
          : null;

      const [directoryState, setDirectoryState] = React.useState(() =>
        directoryStore === null ? null : directoryStore.getSnapshot(),
      );
      React.useEffect(() => {
        if (directoryStore === null) return undefined;
        setDirectoryState(directoryStore.getSnapshot());
        return directoryStore.subscribe(() => setDirectoryState(directoryStore.getSnapshot()));
      }, [directoryStore]);

      const projection = typeof useProjection === 'function' ? useProjection('modelSelection') : undefined;
      const selection = firstSelection([
        isPlainObject(projection) ? projection.next : null,
        isPlainObject(directoryState) ? directoryState.pending : null,
        isPlainObject(projection) ? projection.lastUsed : null,
        isPlainObject(directoryState) ? directoryState.current : null,
      ]);
      const providerId = selection === null ? '' : selection.provider;

      const [snapshot, setSnapshot] = React.useState(null);
      const [now, setNow] = React.useState(() => new Date());
      const [tooltip, setTooltip] = React.useState(null); // { right, bottom } | null
      const [refreshing, setRefreshing] = React.useState(false);
      const [localStale, setLocalStale] = React.useState(false);
      const buttonRef = React.useRef(null);
      const openRouterRef = React.useRef(true);
      const providerRef = React.useRef(providerId);
      providerRef.current = providerId;

      /* New route: paint its own last numbers at once (or dashes for the stock
         OpenRouter row, whose Host answer is never in doubt). */
      React.useEffect(() => {
        setLocalStale(false);
        if (providerId === '') {
          setSnapshot(null);
          return;
        }
        const cached = lastByProvider.get(providerId);
        setSnapshot(cached !== undefined ? cached : providerId === 'openrouter' ? EMPTY_SNAPSHOT : null);
      }, [providerId]);

      /* Poll only while the Host counts this route as OpenRouter. A provider
         switch restarts the effect: the first read settles visibility at once. */
      React.useEffect(() => {
        if (providerId === '') {
          return undefined;
        }
        openRouterRef.current = true;
        let alive = true;
        const controller = new AbortController();
        const load = async (refresh) => {
          try {
            const body = await readSnapshot(providerId, refresh, controller.signal);
            if (!alive || body === null) return;
            openRouterRef.current = body.openrouter === true;
            if (body.openrouter === true) {
              lastByProvider.set(providerId, body);
              setLocalStale(false);
              setSnapshot(body);
            } else {
              setSnapshot(null);
              setTooltip(null);
            }
          } catch (error) {
            /* Keep the last snapshot on screen, marked stale; next poll retries. */
            if (alive) setLocalStale(true);
          } finally {
            if (alive) setRefreshing(false);
          }
        };
        void load(false);
        const timer = setInterval(() => {
          if (openRouterRef.current) void load(false);
        }, POLL_MS);
        const clock = setInterval(() => setNow(new Date()), 20000);
        return () => {
          alive = false;
          controller.abort();
          clearInterval(timer);
          clearInterval(clock);
        };
      }, [providerId]);

      const snapshotMatches = snapshot !== null && (snapshot === EMPTY_SNAPSHOT || snapshot.provider === providerId);
      if (providerId === '' || !snapshotMatches || !isPlainObject(snapshot) || snapshot.openrouter !== true) {
        return null;
      }
      const stale = snapshot.stale === true || localStale;

      const state = stateOf(snapshot);
      const color = STATE_COLOR[state];
      const hasData = typeof snapshot.remaining === 'number' && typeof snapshot.limit === 'number' && snapshot.limit > 0;
      const caption = hasData
        ? String(snapshot.remaining) + ' / ' + String(snapshot.limit)
        : '— / —';
      const fillRatio = hasData ? Math.min(1, Math.max(0, snapshot.remaining / snapshot.limit)) : 0;

      const placeTooltip = () => {
        const rect = buttonRef.current && typeof buttonRef.current.getBoundingClientRect === 'function'
          ? buttonRef.current.getBoundingClientRect()
          : null;
        if (rect === null) return;
        const maxRight = Math.max(8, window.innerWidth - 264);
        setTooltip({
          right: Math.min(Math.max(8, window.innerWidth - rect.right), maxRight),
          bottom: Math.max(8, window.innerHeight - rect.top + 8),
        });
      };

      const refresh = () => {
        if (refreshing) return;
        const clickedProvider = providerId;
        setRefreshing(true);
        void (async () => {
          try {
            const body = await readSnapshot(clickedProvider, true, undefined);
            if (providerRef.current !== clickedProvider) return; // route changed mid-flight
            if (body !== null && body.openrouter === true && body.provider === clickedProvider) {
              lastByProvider.set(clickedProvider, body);
              setLocalStale(false);
              setSnapshot(body);
            }
          } catch (error) {
            /* The stale snapshot stays, marked stale; its tooltip says why. */
            if (providerRef.current === clickedProvider) setLocalStale(true);
          } finally {
            if (providerRef.current === clickedProvider) setRefreshing(false);
          }
        })();
      };

      const errText = errorText(t, snapshot.error);

      const tooltipRows = [
        [t('limit'), hasData ? String(snapshot.limit) : t('never')],
        [t('used'), typeof snapshot.used === 'number' ? String(snapshot.used) : t('never')],
        [t('remaining'), typeof snapshot.remaining === 'number' ? String(snapshot.remaining) : t('never')],
        [t('resetAt'), '00:00 UTC'],
        [t('untilReset'), formatUntilReset(t, now)],
        [t('updatedAt'), typeof snapshot.fetchedAt === 'number'
          ? new Date(snapshot.fetchedAt).toLocaleTimeString('ru-RU', { hour12: false })
          : t('never')],
      ];

      return h(
        React.Fragment,
        null,
        h(
          'button',
          {
            ref: buttonRef,
            type: 'button',
            'aria-busy': refreshing || undefined,
            'aria-describedby': tooltip !== null ? TIP_ID : undefined,
            'aria-label': t('aria', {
              remaining: typeof snapshot.remaining === 'number' ? String(snapshot.remaining) : '—',
              limit: typeof snapshot.limit === 'number' ? String(snapshot.limit) : '—',
            }) + (stale ? ' ' + t('stale') + '.' : ''),
            onClick: refresh,
            onMouseEnter: placeTooltip,
            onMouseLeave: () => setTooltip(null),
            onFocus: placeTooltip,
            onBlur: () => setTooltip(null),
            onKeyDown: (event) => {
              if (event.key === 'Escape') setTooltip(null);
            },
            style: {
              display: 'inline-flex',
              flexDirection: 'column',
              alignItems: 'stretch',
              gap: 3,
              minWidth: 64,
              padding: '2px 2px 3px',
              margin: '0 2px',
              border: 'none',
              background: 'transparent',
              cursor: 'pointer',
              color: color,
              opacity: stale ? 0.65 : refreshing ? 0.6 : 1,
              font: 'inherit',
              textAlign: 'right',
            },
          },
          h(
            'span',
            {
              style: {
                fontSize: 12,
                fontWeight: 600,
                lineHeight: 1.15,
                fontVariantNumeric: 'tabular-nums',
                whiteSpace: 'nowrap',
              },
            },
            caption,
          ),
          h(
            'span',
            {
              style: {
                display: 'block',
                height: 3,
                borderRadius: 999,
                background: 'var(--dsw-alias-border-l2)',
                overflow: 'hidden',
              },
            },
            h('span', {
              style: {
                display: 'block',
                height: '100%',
                width: String(fillRatio * 100) + '%',
                borderRadius: 999,
                background: color,
              },
            }),
          ),
        ),
        tooltip !== null
          ? h(
              'div',
              {
                role: 'tooltip',
                id: TIP_ID,
                style: {
                  position: 'fixed',
                  right: tooltip.right,
                  bottom: tooltip.bottom,
                  zIndex: 1000,
                  minWidth: 232,
                  maxWidth: 'calc(100vw - 16px)',
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: '1px solid var(--dsw-alias-border-l2)',
                  background: 'var(--dsw-alias-bg-overlay)',
                  color: 'var(--dsw-alias-label-primary)',
                  boxShadow: '0 8px 28px rgba(0, 0, 0, 0.28)',
                  pointerEvents: 'none',
                  fontSize: 12,
                  lineHeight: 1.5,
                },
              },
              h('div', { style: { fontWeight: 600, marginBottom: 6 } }, t('title')),
              tooltipRows.map(([label, value]) =>
                h(
                  'div',
                  {
                    key: label,
                    style: { display: 'flex', justifyContent: 'space-between', gap: 16 },
                  },
                  h('span', { style: { color: 'var(--dsw-alias-label-secondary)' } }, label),
                  h('span', { style: { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' } }, value),
                ),
              ),
              stale
                ? h(
                    'div',
                    { style: { marginTop: 6, color: 'var(--dsw-alias-state-warn-primary)' } },
                    t('stale') + (errText ? ' · ' + errText : ''),
                  )
                : errText
                  ? h(
                      'div',
                      { style: { marginTop: 6, color: 'var(--dsw-alias-label-secondary)' } },
                      errText,
                    )
                  : h(
                      'div',
                      { style: { marginTop: 6, color: 'var(--dsw-alias-label-secondary)' } },
                      t('clickRefresh'),
                    ),
            )
          : null,
      );
    }

    class Boundary extends React.Component {
      constructor(props) {
        super(props);
        this.state = { failed: false };
      }
      static getDerivedStateFromError() {
        return { failed: true };
      }
      render() {
        return this.state.failed ? null : this.props.children;
      }
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, dicts));
        const t = ctx.locale.bind(NS);

        /* Beside the model selector: `conversation.input.right` renders in the
           composer's standard controls immediately before the model seat.
           `modelDirectories` belongs to the model-selection Client plugin, so
           registration waits for it — without that UI the indicator simply
           never appears, exactly like the tier chip next to it. */
        ctx.inject(['slots', 'modelDirectories'], (scope) => {
          const models = scope.modelDirectories;

          function QuotaExtension(ownerProps) {
            return h(
              Boundary,
              null,
              h(
                QuotaIndicator,
                Object.assign({}, ownerProps, {
                  t: t,
                  resolveDirectory: (targetSession) => {
                    try {
                      return models.directoryFor(targetSession);
                    } catch (error) {
                      return null;
                    }
                  },
                }),
              ),
            );
          }

          scope.slots.inject('conversation.input.right', () =>
            scope.slots.register(
              { name: 'conversation.input.right', id: 'openrouter-quota', order: -10 },
              QuotaExtension,
            ),
          );
        });
      },
    };
  },
});
