// Local reader transport. Its dependencies are injected so request semantics can be tested
// independently of popup UI and userscript-manager globals.
//
// It also remembers how the reader server has been answering (a circuit breaker): after
// `failureThreshold` consecutive connection failures or timeouts it fails fast for `cooldownMs`
// instead of sending each hover, search and highlight off to wait out its own timeout, then lets
// one probe through; any answer from the server (an HTTP error included) closes it again. A request
// given its own longer timeout (a Refresh-all channel, which may run for a minute against outside
// engines) is not counted against the server when it fails: that says more about the channel.
// `health()` reads it as ok / slow / down and `stats()` gives the last requests' timings.
/**
 * @typedef {object} ZooLocalTransportOptions
 * @property {string} baseUrl
 * @property {() => number} getTimeout
 * @property {(details: ZooRequestDetails) => void} send
 * @property {() => number} [now] clock in ms (tests pass a fake one)
 * @property {number} [failureThreshold] consecutive connection failures that open the breaker (3)
 * @property {number} [cooldownMs] how long an open breaker fails fast before one probe (30000)
 * @property {number} [slowMs] an answer slower than this, at the default timeout, reads as slow (3000)
 * @property {(health: ZooLocalHealth) => void} [onHealthChange]
 */
/**
 * @typedef {object} ZooRequestDetails
 * @property {string} method
 * @property {string} url
 * @property {number} timeout
 * @property {(response: {status: number, responseText?: string}) => void} onload
 * @property {() => void} onerror
 * @property {() => void} ontimeout
 * @property {string} [data]
 * @property {Record<string, string>} [headers]
 */
/** @typedef {'ok' | 'slow' | 'down'} ZooLocalHealth */
/**
 * @typedef {object} ZooLocalRequestRecord
 * @property {string} method
 * @property {string} path the path only; query parameters (the words looked up) are not kept
 * @property {number} ms
 * @property {string} outcome 'ok', 'http <status>', 'bad response', 'failed' or 'timed out'
 * @property {number} at
 */
/**
 * @typedef {object} ZooLocalStats
 * @property {ZooLocalHealth} health
 * @property {number} consecutiveFailures
 * @property {number} retryInMs while down: how long until the next probe may go
 * @property {number} skipped requests refused fast while the breaker was open
 * @property {ZooLocalRequestRecord[]} recent the last 20 requests, oldest first
 */
/**
 * @typedef {((method: string, path: string, params: Record<string, any> | null | undefined, body: string | undefined,
 *   timeout?: number) => Promise<any>) & {health: () => ZooLocalHealth, stats: () => ZooLocalStats}} ZooLocalTransport
 */
var ZOO_LOCAL_STATS_LIMIT = 20;

/**
 * Tells `onHealthChange` when the health differs from what it was last told. The listener draws on a
 * third-party page; whatever it throws must not stop the request it rode in on from settling (that
 * promise would hang, its watchdog already cleared), so a throw is logged once and swallowed.
 * @param {((health: ZooLocalHealth) => void) | undefined} onHealthChange
 * @returns {(health: ZooLocalHealth) => void}
 */
function createZooHealthAnnouncer(onHealthChange) {
  /** @type {ZooLocalHealth} */
  var announced = 'ok';
  var listenerFailed = false;
  return function (next) {
    if (next === announced) return;
    announced = next;
    if (!onHealthChange) return;
    try {
      onHealthChange(next);
    } catch (error) {
      if (!listenerFailed && typeof console !== 'undefined')
        console.error('[Zoopdog] reader-server health listener:', error);
      listenerFailed = true;
    }
  };
}

/**
 * The breaker and the request log, apart from how a request is sent.
 * @param {ZooLocalTransportOptions} options
 */
function createZooLocalBreaker(options) {
  var now =
    options.now ||
    function () {
      return Date.now();
    };
  var threshold = options.failureThreshold || 3;
  var cooldown = options.cooldownMs || 30000;
  var slowMs = options.slowMs || 3000;
  var failures = 0;
  var openUntil = 0; // non-zero while the breaker is open (or half-open, waiting on its probe)
  var probing = false;
  var lastSlow = false;
  var skipped = 0;
  /** @type {ZooLocalRequestRecord[]} */
  var recent = [];
  var tell = createZooHealthAnnouncer(options.onHealthChange);

  /** @returns {ZooLocalHealth} */
  function health() {
    if (openUntil) return 'down';
    return failures || lastSlow ? 'slow' : 'ok';
  }
  function announce() {
    tell(health());
  }

  return {
    now: now,
    health: health,
    // Before sending: an Error to fail with while open, or whether this request is the one probe.
    /** @returns {{probe: boolean} | Error} */
    admit: function () {
      if (!openUntil) return { probe: false };
      var wait = openUntil - now();
      if (wait <= 0 && !probing) {
        probing = true; // the cooldown is over: this request is the one probe
        return { probe: true };
      }
      skipped += 1;
      var retry = Math.max(1, Math.ceil(Math.max(wait, 0) / 1000));
      var down = /** @type {Error & {unreachable?: boolean}} */ (
        new Error('reader server unreachable (' + failures + ' failed requests); next try in ' + retry + ' s')
      );
      down.unreachable = true;
      return down;
    },
    // After a request: `outcome` is what it says about the server -- 'answered' (it replied, however),
    // 'unreachable' (connection failure or timeout) or null (never sent).
    /**
     * @param {{method: string, path: string, started: number, probe: boolean, ownTimeout: boolean}} request
     * @param {'answered' | 'unreachable' | null} outcome @param {string} label
     */
    settle: function (request, outcome, label) {
      if (request.probe) probing = false;
      if (!outcome) return;
      var ms = now() - request.started;
      // A path may carry its own query (a server-made action); only the part before `?` is kept.
      recent.push({
        method: request.method,
        path: request.path.split('?')[0],
        ms: ms,
        outcome: label,
        at: request.started,
      });
      if (recent.length > ZOO_LOCAL_STATS_LIMIT) recent.shift();
      if (outcome === 'answered') {
        failures = 0;
        openUntil = 0;
        lastSlow = !request.ownTimeout && ms > slowMs;
      } else if (request.probe || !request.ownTimeout) {
        failures += 1;
        if (request.probe || failures >= threshold) openUntil = now() + cooldown;
      }
      announce();
    },
    /** @returns {ZooLocalStats} */
    stats: function () {
      return {
        health: health(),
        consecutiveFailures: failures,
        retryInMs: openUntil ? Math.max(0, openUntil - now()) : 0,
        skipped: skipped,
        recent: recent.map(function (record) {
          return Object.assign({}, record);
        }),
      };
    },
  };
}

/** @param {string} baseUrl @param {string} path @param {Record<string, any> | null | undefined} params */
function zooLocalRequestUrl(baseUrl, path, params) {
  /** @type {string[]} */
  var pairs = [];
  if (params) {
    Object.keys(params).forEach(function (key) {
      var value = params[key];
      if (value === undefined || value === null || value === '') return;
      pairs.push(encodeURIComponent(key) + '=' + encodeURIComponent(value));
    });
  }
  var query = pairs.join('&');
  return baseUrl + path + (query ? (path.indexOf('?') === -1 ? '?' : '&') + query : '');
}

// What an answer means: the parsed payload, or the error to reject with and its log label.
/** @param {{status: number, responseText?: string}} response @returns {{payload: any} | {error: Error, label: string}} */
function zooReadLocalResponse(response) {
  /** @type {any} */
  var payload = {};
  var parsed = true;
  try {
    payload = JSON.parse(response.responseText || '');
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Expected object');
  } catch (parseError) {
    parsed = false;
    payload = {};
  }
  var ok = response.status >= 200 && response.status < 300;
  if (ok && parsed) return { payload: payload };
  // A 2xx body that is not JSON is a broken answer, not an empty result; an error body may be
  // any JSON (`null` included), so it is read defensively rather than thrown on.
  var info = payload && typeof payload === 'object' ? payload : {};
  var failure = /** @type {Error & {status?: number, payload?: any}} */ (
    new Error(
      ok
        ? 'Invalid response from reader server; check whether the change was saved before retrying.'
        : info.error || info.message || 'request failed (' + response.status + ')'
    )
  );
  failure.status = response.status;
  failure.payload = payload;
  return { error: failure, label: ok ? 'bad response' : 'http ' + response.status };
}

/** @param {ZooLocalTransportOptions} options @returns {ZooLocalTransport} */
function createZooLocalTransport(options) {
  var breaker = createZooLocalBreaker(options);
  /**
   * @param {string} method
   * @param {string} path
   * @param {Record<string, any> | null | undefined} params
   * @param {string | undefined} body
   * @param {number} [timeout]
   * @returns {Promise<any>}
   */
  function request(method, path, params, body, timeout) {
    var limit = timeout || options.getTimeout();
    return new Promise(function (resolve, reject) {
      var settled = false;
      var record = { method: method, path: path, started: breaker.now(), probe: false, ownTimeout: Boolean(timeout) };
      /** @type {any} */
      var watchdog = null;
      /**
       * @param {(value: any) => void} callback @param {any} value
       * @param {'answered' | 'unreachable' | null} outcome @param {string} [label]
       */
      function settle(callback, value, outcome, label) {
        if (settled) return;
        settled = true;
        clearTimeout(watchdog);
        breaker.settle(record, outcome, label || 'ok');
        callback(value);
      }
      // A path can come from the server (a Notes channel's action buttons); one that does not start with
      // `/` would be joined onto the port (`http://127.0.0.1:8770evil`), so it is refused before sending.
      if (typeof path !== 'string' || path.charAt(0) !== '/') {
        settle(reject, new Error('invalid request path'), null);
        return;
      }
      var admitted = breaker.admit();
      if (admitted instanceof Error) {
        settle(reject, admitted, null);
        return;
      }
      record.probe = admitted.probe;
      watchdog = setTimeout(function () {
        settle(reject, new Error('request timed out'), 'unreachable', 'timed out');
      }, limit + 25);
      try {
        /** @type {ZooRequestDetails} */
        var details = {
          method: method,
          url: zooLocalRequestUrl(options.baseUrl, path, params),
          timeout: limit,
          onload: function (response) {
            var answer = zooReadLocalResponse(response);
            if ('error' in answer) settle(reject, answer.error, 'answered', answer.label);
            else settle(resolve, answer.payload, 'answered');
          },
          onerror: function () {
            settle(reject, new Error('request failed'), 'unreachable', 'failed');
          },
          ontimeout: function () {
            settle(reject, new Error('request timed out'), 'unreachable', 'timed out');
          },
        };
        if (body !== undefined) {
          details.data = body;
          details.headers = { 'Content-Type': 'application/json' };
        }
        options.send(details);
      } catch (error) {
        settle(reject, error, null);
      }
    });
  }

  return Object.assign(request, { health: breaker.health, stats: breaker.stats });
}
