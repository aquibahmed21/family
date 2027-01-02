var _a, _b;
(function polyfill() {
  const relList = document.createElement("link").relList;
  if (relList && relList.supports && relList.supports("modulepreload")) {
    return;
  }
  for (const link of document.querySelectorAll('link[rel="modulepreload"]')) {
    processPreload(link);
  }
  new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type !== "childList") {
        continue;
      }
      for (const node of mutation.addedNodes) {
        if (node.tagName === "LINK" && node.rel === "modulepreload")
          processPreload(node);
      }
    }
  }).observe(document, { childList: true, subtree: true });
  function getFetchOpts(link) {
    const fetchOpts = {};
    if (link.integrity) fetchOpts.integrity = link.integrity;
    if (link.referrerPolicy) fetchOpts.referrerPolicy = link.referrerPolicy;
    if (link.crossOrigin === "use-credentials")
      fetchOpts.credentials = "include";
    else if (link.crossOrigin === "anonymous") fetchOpts.credentials = "omit";
    else fetchOpts.credentials = "same-origin";
    return fetchOpts;
  }
  function processPreload(link) {
    if (link.ep)
      return;
    link.ep = true;
    const fetchOpts = getFetchOpts(link);
    fetch(link.href, fetchOpts);
  }
})();
const PACKET_TYPES = /* @__PURE__ */ Object.create(null);
PACKET_TYPES["open"] = "0";
PACKET_TYPES["close"] = "1";
PACKET_TYPES["ping"] = "2";
PACKET_TYPES["pong"] = "3";
PACKET_TYPES["message"] = "4";
PACKET_TYPES["upgrade"] = "5";
PACKET_TYPES["noop"] = "6";
const PACKET_TYPES_REVERSE = /* @__PURE__ */ Object.create(null);
Object.keys(PACKET_TYPES).forEach((key) => {
  PACKET_TYPES_REVERSE[PACKET_TYPES[key]] = key;
});
const ERROR_PACKET = { type: "error", data: "parser error" };
const withNativeBlob$1 = typeof Blob === "function" || typeof Blob !== "undefined" && Object.prototype.toString.call(Blob) === "[object BlobConstructor]";
const withNativeArrayBuffer$2 = typeof ArrayBuffer === "function";
const isView$1 = (obj) => {
  return typeof ArrayBuffer.isView === "function" ? ArrayBuffer.isView(obj) : obj && obj.buffer instanceof ArrayBuffer;
};
const encodePacket = ({ type, data: data2 }, supportsBinary, callback) => {
  if (withNativeBlob$1 && data2 instanceof Blob) {
    if (supportsBinary) {
      return callback(data2);
    } else {
      return encodeBlobAsBase64(data2, callback);
    }
  } else if (withNativeArrayBuffer$2 && (data2 instanceof ArrayBuffer || isView$1(data2))) {
    if (supportsBinary) {
      return callback(data2);
    } else {
      return encodeBlobAsBase64(new Blob([data2]), callback);
    }
  }
  return callback(PACKET_TYPES[type] + (data2 || ""));
};
const encodeBlobAsBase64 = (data2, callback) => {
  const fileReader = new FileReader();
  fileReader.onload = function() {
    const content = fileReader.result.split(",")[1];
    callback("b" + (content || ""));
  };
  return fileReader.readAsDataURL(data2);
};
function toArray(data2) {
  if (data2 instanceof Uint8Array) {
    return data2;
  } else if (data2 instanceof ArrayBuffer) {
    return new Uint8Array(data2);
  } else {
    return new Uint8Array(data2.buffer, data2.byteOffset, data2.byteLength);
  }
}
let TEXT_ENCODER;
function encodePacketToBinary(packet, callback) {
  if (withNativeBlob$1 && packet.data instanceof Blob) {
    return packet.data.arrayBuffer().then(toArray).then(callback);
  } else if (withNativeArrayBuffer$2 && (packet.data instanceof ArrayBuffer || isView$1(packet.data))) {
    return callback(toArray(packet.data));
  }
  encodePacket(packet, false, (encoded) => {
    if (!TEXT_ENCODER) {
      TEXT_ENCODER = new TextEncoder();
    }
    callback(TEXT_ENCODER.encode(encoded));
  });
}
const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const lookup$1 = typeof Uint8Array === "undefined" ? [] : new Uint8Array(256);
for (let i = 0; i < chars.length; i++) {
  lookup$1[chars.charCodeAt(i)] = i;
}
const decode$1 = (base64) => {
  let bufferLength = base64.length * 0.75, len = base64.length, i, p = 0, encoded1, encoded2, encoded3, encoded4;
  if (base64[base64.length - 1] === "=") {
    bufferLength--;
    if (base64[base64.length - 2] === "=") {
      bufferLength--;
    }
  }
  const arraybuffer = new ArrayBuffer(bufferLength), bytes = new Uint8Array(arraybuffer);
  for (i = 0; i < len; i += 4) {
    encoded1 = lookup$1[base64.charCodeAt(i)];
    encoded2 = lookup$1[base64.charCodeAt(i + 1)];
    encoded3 = lookup$1[base64.charCodeAt(i + 2)];
    encoded4 = lookup$1[base64.charCodeAt(i + 3)];
    bytes[p++] = encoded1 << 2 | encoded2 >> 4;
    bytes[p++] = (encoded2 & 15) << 4 | encoded3 >> 2;
    bytes[p++] = (encoded3 & 3) << 6 | encoded4 & 63;
  }
  return arraybuffer;
};
const withNativeArrayBuffer$1 = typeof ArrayBuffer === "function";
const decodePacket = (encodedPacket, binaryType) => {
  if (typeof encodedPacket !== "string") {
    return {
      type: "message",
      data: mapBinary(encodedPacket, binaryType)
    };
  }
  const type = encodedPacket.charAt(0);
  if (type === "b") {
    return {
      type: "message",
      data: decodeBase64Packet(encodedPacket.substring(1), binaryType)
    };
  }
  const packetType = PACKET_TYPES_REVERSE[type];
  if (!packetType) {
    return ERROR_PACKET;
  }
  return encodedPacket.length > 1 ? {
    type: PACKET_TYPES_REVERSE[type],
    data: encodedPacket.substring(1)
  } : {
    type: PACKET_TYPES_REVERSE[type]
  };
};
const decodeBase64Packet = (data2, binaryType) => {
  if (withNativeArrayBuffer$1) {
    const decoded = decode$1(data2);
    return mapBinary(decoded, binaryType);
  } else {
    return { base64: true, data: data2 };
  }
};
const mapBinary = (data2, binaryType) => {
  switch (binaryType) {
    case "blob":
      if (data2 instanceof Blob) {
        return data2;
      } else {
        return new Blob([data2]);
      }
    case "arraybuffer":
    default:
      if (data2 instanceof ArrayBuffer) {
        return data2;
      } else {
        return data2.buffer;
      }
  }
};
const SEPARATOR = String.fromCharCode(30);
const encodePayload = (packets, callback) => {
  const length = packets.length;
  const encodedPackets = new Array(length);
  let count = 0;
  packets.forEach((packet, i) => {
    encodePacket(packet, false, (encodedPacket) => {
      encodedPackets[i] = encodedPacket;
      if (++count === length) {
        callback(encodedPackets.join(SEPARATOR));
      }
    });
  });
};
const decodePayload = (encodedPayload, binaryType) => {
  const encodedPackets = encodedPayload.split(SEPARATOR);
  const packets = [];
  for (let i = 0; i < encodedPackets.length; i++) {
    const decodedPacket = decodePacket(encodedPackets[i], binaryType);
    packets.push(decodedPacket);
    if (decodedPacket.type === "error") {
      break;
    }
  }
  return packets;
};
function createPacketEncoderStream() {
  return new TransformStream({
    transform(packet, controller) {
      encodePacketToBinary(packet, (encodedPacket) => {
        const payloadLength = encodedPacket.length;
        let header;
        if (payloadLength < 126) {
          header = new Uint8Array(1);
          new DataView(header.buffer).setUint8(0, payloadLength);
        } else if (payloadLength < 65536) {
          header = new Uint8Array(3);
          const view = new DataView(header.buffer);
          view.setUint8(0, 126);
          view.setUint16(1, payloadLength);
        } else {
          header = new Uint8Array(9);
          const view = new DataView(header.buffer);
          view.setUint8(0, 127);
          view.setBigUint64(1, BigInt(payloadLength));
        }
        if (packet.data && typeof packet.data !== "string") {
          header[0] |= 128;
        }
        controller.enqueue(header);
        controller.enqueue(encodedPacket);
      });
    }
  });
}
let TEXT_DECODER;
function totalLength(chunks) {
  return chunks.reduce((acc, chunk) => acc + chunk.length, 0);
}
function concatChunks(chunks, size) {
  if (chunks[0].length === size) {
    return chunks.shift();
  }
  const buffer = new Uint8Array(size);
  let j = 0;
  for (let i = 0; i < size; i++) {
    buffer[i] = chunks[0][j++];
    if (j === chunks[0].length) {
      chunks.shift();
      j = 0;
    }
  }
  if (chunks.length && j < chunks[0].length) {
    chunks[0] = chunks[0].slice(j);
  }
  return buffer;
}
function createPacketDecoderStream(maxPayload, binaryType) {
  if (!TEXT_DECODER) {
    TEXT_DECODER = new TextDecoder();
  }
  const chunks = [];
  let state = 0;
  let expectedLength = -1;
  let isBinary2 = false;
  return new TransformStream({
    transform(chunk, controller) {
      chunks.push(chunk);
      while (true) {
        if (state === 0) {
          if (totalLength(chunks) < 1) {
            break;
          }
          const header = concatChunks(chunks, 1);
          isBinary2 = (header[0] & 128) === 128;
          expectedLength = header[0] & 127;
          if (expectedLength < 126) {
            state = 3;
          } else if (expectedLength === 126) {
            state = 1;
          } else {
            state = 2;
          }
        } else if (state === 1) {
          if (totalLength(chunks) < 2) {
            break;
          }
          const headerArray = concatChunks(chunks, 2);
          expectedLength = new DataView(headerArray.buffer, headerArray.byteOffset, headerArray.length).getUint16(0);
          state = 3;
        } else if (state === 2) {
          if (totalLength(chunks) < 8) {
            break;
          }
          const headerArray = concatChunks(chunks, 8);
          const view = new DataView(headerArray.buffer, headerArray.byteOffset, headerArray.length);
          const n = view.getUint32(0);
          if (n > Math.pow(2, 53 - 32) - 1) {
            controller.enqueue(ERROR_PACKET);
            break;
          }
          expectedLength = n * Math.pow(2, 32) + view.getUint32(4);
          state = 3;
        } else {
          if (totalLength(chunks) < expectedLength) {
            break;
          }
          const data2 = concatChunks(chunks, expectedLength);
          controller.enqueue(decodePacket(isBinary2 ? data2 : TEXT_DECODER.decode(data2), binaryType));
          state = 0;
        }
        if (expectedLength === 0 || expectedLength > maxPayload) {
          controller.enqueue(ERROR_PACKET);
          break;
        }
      }
    }
  });
}
const protocol = 4;
function Emitter(obj) {
  if (obj) return mixin(obj);
}
function mixin(obj) {
  for (var key in Emitter.prototype) {
    obj[key] = Emitter.prototype[key];
  }
  return obj;
}
Emitter.prototype.on = Emitter.prototype.addEventListener = function(event, fn) {
  this._callbacks = this._callbacks || {};
  (this._callbacks["$" + event] = this._callbacks["$" + event] || []).push(fn);
  return this;
};
Emitter.prototype.once = function(event, fn) {
  function on2() {
    this.off(event, on2);
    fn.apply(this, arguments);
  }
  on2.fn = fn;
  this.on(event, on2);
  return this;
};
Emitter.prototype.off = Emitter.prototype.removeListener = Emitter.prototype.removeAllListeners = Emitter.prototype.removeEventListener = function(event, fn) {
  this._callbacks = this._callbacks || {};
  if (0 == arguments.length) {
    this._callbacks = {};
    return this;
  }
  var callbacks = this._callbacks["$" + event];
  if (!callbacks) return this;
  if (1 == arguments.length) {
    delete this._callbacks["$" + event];
    return this;
  }
  var cb;
  for (var i = 0; i < callbacks.length; i++) {
    cb = callbacks[i];
    if (cb === fn || cb.fn === fn) {
      callbacks.splice(i, 1);
      break;
    }
  }
  if (callbacks.length === 0) {
    delete this._callbacks["$" + event];
  }
  return this;
};
Emitter.prototype.emit = function(event) {
  this._callbacks = this._callbacks || {};
  var args = new Array(arguments.length - 1), callbacks = this._callbacks["$" + event];
  for (var i = 1; i < arguments.length; i++) {
    args[i - 1] = arguments[i];
  }
  if (callbacks) {
    callbacks = callbacks.slice(0);
    for (var i = 0, len = callbacks.length; i < len; ++i) {
      callbacks[i].apply(this, args);
    }
  }
  return this;
};
Emitter.prototype.emitReserved = Emitter.prototype.emit;
Emitter.prototype.listeners = function(event) {
  this._callbacks = this._callbacks || {};
  return this._callbacks["$" + event] || [];
};
Emitter.prototype.hasListeners = function(event) {
  return !!this.listeners(event).length;
};
const nextTick = (() => {
  const isPromiseAvailable = typeof Promise === "function" && typeof Promise.resolve === "function";
  if (isPromiseAvailable) {
    return (cb) => Promise.resolve().then(cb);
  } else {
    return (cb, setTimeoutFn) => setTimeoutFn(cb, 0);
  }
})();
const globalThisShim = (() => {
  if (typeof self !== "undefined") {
    return self;
  } else if (typeof window !== "undefined") {
    return window;
  } else {
    return Function("return this")();
  }
})();
const defaultBinaryType = "arraybuffer";
function createCookieJar() {
}
function pick(obj, ...attr) {
  return attr.reduce((acc, k) => {
    if (obj.hasOwnProperty(k)) {
      acc[k] = obj[k];
    }
    return acc;
  }, {});
}
const NATIVE_SET_TIMEOUT = globalThisShim.setTimeout;
const NATIVE_CLEAR_TIMEOUT = globalThisShim.clearTimeout;
function installTimerFunctions(obj, opts) {
  if (opts.useNativeTimers) {
    obj.setTimeoutFn = NATIVE_SET_TIMEOUT.bind(globalThisShim);
    obj.clearTimeoutFn = NATIVE_CLEAR_TIMEOUT.bind(globalThisShim);
  } else {
    obj.setTimeoutFn = globalThisShim.setTimeout.bind(globalThisShim);
    obj.clearTimeoutFn = globalThisShim.clearTimeout.bind(globalThisShim);
  }
}
function byteLength(obj) {
  var _a2;
  if (typeof obj === "string") {
    return utf8Length(obj);
  }
  return Math.ceil(((_a2 = obj.byteLength) !== null && _a2 !== void 0 ? _a2 : obj.size) / 3) * 4;
}
function utf8Length(str) {
  let c = 0, length = 0;
  for (let i = 0, l = str.length; i < l; i++) {
    c = str.charCodeAt(i);
    if (c < 128) {
      length += 1;
    } else if (c < 2048) {
      length += 2;
    } else if (c < 55296 || c >= 57344) {
      length += 3;
    } else {
      i++;
      length += 4;
    }
  }
  return length;
}
function randomString() {
  return Date.now().toString(36).substring(3) + Math.random().toString(36).substring(2, 5);
}
function encode(obj) {
  let str = "";
  for (let i in obj) {
    if (obj.hasOwnProperty(i)) {
      if (str.length)
        str += "&";
      str += encodeURIComponent(i) + "=" + encodeURIComponent(obj[i]);
    }
  }
  return str;
}
function decode(qs) {
  let qry = {};
  let pairs = qs.split("&");
  for (let i = 0, l = pairs.length; i < l; i++) {
    let pair = pairs[i].split("=");
    qry[decodeURIComponent(pair[0])] = decodeURIComponent(pair.slice(1).join("="));
  }
  return qry;
}
class TransportError extends Error {
  constructor(reason, description, context) {
    super(reason);
    this.description = description;
    this.context = context;
    this.type = "TransportError";
  }
}
class Transport extends Emitter {
  /**
   * Transport abstract constructor.
   *
   * @param {Object} opts - options
   * @protected
   */
  constructor(opts) {
    super();
    this.writable = false;
    installTimerFunctions(this, opts);
    this.opts = opts;
    this.query = opts.query;
    this.socket = opts.socket;
    this.supportsBinary = !opts.forceBase64;
  }
  /**
   * Emits an error.
   *
   * @param {String} reason
   * @param description
   * @param context - the error context
   * @return {Transport} for chaining
   * @protected
   */
  onError(reason, description, context) {
    super.emitReserved("error", new TransportError(reason, description, context));
    return this;
  }
  /**
   * Opens the transport.
   */
  open() {
    this.readyState = "opening";
    this.doOpen();
    return this;
  }
  /**
   * Closes the transport.
   */
  close() {
    if (this.readyState === "opening" || this.readyState === "open") {
      this.doClose();
      this.onClose();
    }
    return this;
  }
  /**
   * Sends multiple packets.
   *
   * @param {Array} packets
   */
  send(packets) {
    if (this.readyState === "open") {
      this.write(packets);
    }
  }
  /**
   * Called upon open
   *
   * @protected
   */
  onOpen() {
    this.readyState = "open";
    this.writable = true;
    super.emitReserved("open");
  }
  /**
   * Called with data.
   *
   * @param {String} data
   * @protected
   */
  onData(data2) {
    const packet = decodePacket(data2, this.socket.binaryType);
    this.onPacket(packet);
  }
  /**
   * Called with a decoded packet.
   *
   * @protected
   */
  onPacket(packet) {
    super.emitReserved("packet", packet);
  }
  /**
   * Called upon close.
   *
   * @protected
   */
  onClose(details) {
    this.readyState = "closed";
    super.emitReserved("close", details);
  }
  /**
   * Pauses the transport, in order not to lose packets during an upgrade.
   *
   * @param onPause
   */
  pause(onPause) {
  }
  createUri(schema, query = {}) {
    return schema + "://" + this._hostname() + this._port() + this.opts.path + this._query(query);
  }
  _hostname() {
    const hostname = this.opts.hostname;
    return hostname.indexOf(":") === -1 ? hostname : "[" + hostname + "]";
  }
  _port() {
    if (this.opts.port && (this.opts.secure && Number(this.opts.port) !== 443 || !this.opts.secure && Number(this.opts.port) !== 80)) {
      return ":" + this.opts.port;
    } else {
      return "";
    }
  }
  _query(query) {
    const encodedQuery = encode(query);
    return encodedQuery.length ? "?" + encodedQuery : "";
  }
}
class Polling extends Transport {
  constructor() {
    super(...arguments);
    this._polling = false;
  }
  get name() {
    return "polling";
  }
  /**
   * Opens the socket (triggers polling). We write a PING message to determine
   * when the transport is open.
   *
   * @protected
   */
  doOpen() {
    this._poll();
  }
  /**
   * Pauses polling.
   *
   * @param {Function} onPause - callback upon buffers are flushed and transport is paused
   * @package
   */
  pause(onPause) {
    this.readyState = "pausing";
    const pause = () => {
      this.readyState = "paused";
      onPause();
    };
    if (this._polling || !this.writable) {
      let total = 0;
      if (this._polling) {
        total++;
        this.once("pollComplete", function() {
          --total || pause();
        });
      }
      if (!this.writable) {
        total++;
        this.once("drain", function() {
          --total || pause();
        });
      }
    } else {
      pause();
    }
  }
  /**
   * Starts polling cycle.
   *
   * @private
   */
  _poll() {
    this._polling = true;
    this.doPoll();
    this.emitReserved("poll");
  }
  /**
   * Overloads onData to detect payloads.
   *
   * @protected
   */
  onData(data2) {
    const callback = (packet) => {
      if ("opening" === this.readyState && packet.type === "open") {
        this.onOpen();
      }
      if ("close" === packet.type) {
        this.onClose({ description: "transport closed by the server" });
        return false;
      }
      this.onPacket(packet);
    };
    decodePayload(data2, this.socket.binaryType).forEach(callback);
    if ("closed" !== this.readyState) {
      this._polling = false;
      this.emitReserved("pollComplete");
      if ("open" === this.readyState) {
        this._poll();
      }
    }
  }
  /**
   * For polling, send a close packet.
   *
   * @protected
   */
  doClose() {
    if (this.readyState === "open") {
      this.write([{ type: "close" }]);
    }
  }
  /**
   * Writes a packets payload.
   *
   * @param {Array} packets - data packets
   * @protected
   */
  write(packets) {
    this.writable = false;
    encodePayload(packets, (data2) => {
      this.doWrite(data2, () => {
        this.writable = true;
        this.emitReserved("drain");
      });
    });
  }
  /**
   * Generates uri for connection.
   *
   * @private
   */
  uri() {
    const schema = this.opts.secure ? "https" : "http";
    const query = this.query || {};
    if (false !== this.opts.timestampRequests) {
      query[this.opts.timestampParam] = randomString();
    }
    if (!this.supportsBinary && !query.sid) {
      query.b64 = 1;
    }
    return this.createUri(schema, query);
  }
}
let value = false;
try {
  value = typeof XMLHttpRequest !== "undefined" && "withCredentials" in new XMLHttpRequest();
} catch (err) {
}
const hasCORS = value;
function empty() {
}
class BaseXHR extends Polling {
  /**
   * XHR Polling constructor.
   *
   * @param {Object} opts
   * @package
   */
  constructor(opts) {
    super(opts);
    if (typeof location !== "undefined") {
      const isSSL = "https:" === location.protocol;
      let port = location.port;
      if (!port) {
        port = isSSL ? "443" : "80";
      }
      this.xd = typeof location !== "undefined" && opts.hostname !== location.hostname || port !== opts.port;
    }
  }
  /**
   * Sends data.
   *
   * @param {String} data - data to send.
   * @param {Function} fn - called upon flush.
   * @private
   */
  doWrite(data2, fn) {
    const req = this.request({
      method: "POST",
      data: data2
    });
    req.on("success", fn);
    req.on("error", (xhrStatus, context) => {
      this.onError("xhr post error", xhrStatus, context);
    });
  }
  /**
   * Starts a poll cycle.
   *
   * @private
   */
  doPoll() {
    const req = this.request();
    req.on("data", this.onData.bind(this));
    req.on("error", (xhrStatus, context) => {
      this.onError("xhr poll error", xhrStatus, context);
    });
    this.pollXhr = req;
  }
}
class Request extends Emitter {
  /**
   * Request constructor
   *
   * @param {Object} options
   * @package
   */
  constructor(createRequest, uri, opts) {
    super();
    this.createRequest = createRequest;
    installTimerFunctions(this, opts);
    this._opts = opts;
    this._method = opts.method || "GET";
    this._uri = uri;
    this._data = void 0 !== opts.data ? opts.data : null;
    this._create();
  }
  /**
   * Creates the XHR object and sends the request.
   *
   * @private
   */
  _create() {
    var _a2;
    const opts = pick(this._opts, "agent", "pfx", "key", "passphrase", "cert", "ca", "ciphers", "rejectUnauthorized", "autoUnref");
    opts.xdomain = !!this._opts.xd;
    const xhr = this._xhr = this.createRequest(opts);
    try {
      xhr.open(this._method, this._uri, true);
      try {
        if (this._opts.extraHeaders) {
          xhr.setDisableHeaderCheck && xhr.setDisableHeaderCheck(true);
          for (let i in this._opts.extraHeaders) {
            if (this._opts.extraHeaders.hasOwnProperty(i)) {
              xhr.setRequestHeader(i, this._opts.extraHeaders[i]);
            }
          }
        }
      } catch (e) {
      }
      if ("POST" === this._method) {
        try {
          xhr.setRequestHeader("Content-type", "text/plain;charset=UTF-8");
        } catch (e) {
        }
      }
      try {
        xhr.setRequestHeader("Accept", "*/*");
      } catch (e) {
      }
      (_a2 = this._opts.cookieJar) === null || _a2 === void 0 ? void 0 : _a2.addCookies(xhr);
      if ("withCredentials" in xhr) {
        xhr.withCredentials = this._opts.withCredentials;
      }
      if (this._opts.requestTimeout) {
        xhr.timeout = this._opts.requestTimeout;
      }
      xhr.onreadystatechange = () => {
        var _a3;
        if (xhr.readyState === 3) {
          (_a3 = this._opts.cookieJar) === null || _a3 === void 0 ? void 0 : _a3.parseCookies(
            // @ts-ignore
            xhr.getResponseHeader("set-cookie")
          );
        }
        if (4 !== xhr.readyState)
          return;
        if (200 === xhr.status || 1223 === xhr.status) {
          this._onLoad();
        } else {
          this.setTimeoutFn(() => {
            this._onError(typeof xhr.status === "number" ? xhr.status : 0);
          }, 0);
        }
      };
      xhr.send(this._data);
    } catch (e) {
      this.setTimeoutFn(() => {
        this._onError(e);
      }, 0);
      return;
    }
    if (typeof document !== "undefined") {
      this._index = Request.requestsCount++;
      Request.requests[this._index] = this;
    }
  }
  /**
   * Called upon error.
   *
   * @private
   */
  _onError(err) {
    this.emitReserved("error", err, this._xhr);
    this._cleanup(true);
  }
  /**
   * Cleans up house.
   *
   * @private
   */
  _cleanup(fromError) {
    if ("undefined" === typeof this._xhr || null === this._xhr) {
      return;
    }
    this._xhr.onreadystatechange = empty;
    if (fromError) {
      try {
        this._xhr.abort();
      } catch (e) {
      }
    }
    if (typeof document !== "undefined") {
      delete Request.requests[this._index];
    }
    this._xhr = null;
  }
  /**
   * Called upon load.
   *
   * @private
   */
  _onLoad() {
    const data2 = this._xhr.responseText;
    if (data2 !== null) {
      this.emitReserved("data", data2);
      this.emitReserved("success");
      this._cleanup();
    }
  }
  /**
   * Aborts the request.
   *
   * @package
   */
  abort() {
    this._cleanup();
  }
}
Request.requestsCount = 0;
Request.requests = {};
if (typeof document !== "undefined") {
  if (typeof attachEvent === "function") {
    attachEvent("onunload", unloadHandler);
  } else if (typeof addEventListener === "function") {
    const terminationEvent = "onpagehide" in globalThisShim ? "pagehide" : "unload";
    addEventListener(terminationEvent, unloadHandler, false);
  }
}
function unloadHandler() {
  for (let i in Request.requests) {
    if (Request.requests.hasOwnProperty(i)) {
      Request.requests[i].abort();
    }
  }
}
const hasXHR2 = function() {
  const xhr = newRequest({
    xdomain: false
  });
  return xhr && xhr.responseType !== null;
}();
class XHR extends BaseXHR {
  constructor(opts) {
    super(opts);
    const forceBase64 = opts && opts.forceBase64;
    this.supportsBinary = hasXHR2 && !forceBase64;
  }
  request(opts = {}) {
    Object.assign(opts, { xd: this.xd }, this.opts);
    return new Request(newRequest, this.uri(), opts);
  }
}
function newRequest(opts) {
  const xdomain = opts.xdomain;
  try {
    if ("undefined" !== typeof XMLHttpRequest && (!xdomain || hasCORS)) {
      return new XMLHttpRequest();
    }
  } catch (e) {
  }
  if (!xdomain) {
    try {
      return new globalThisShim[["Active"].concat("Object").join("X")]("Microsoft.XMLHTTP");
    } catch (e) {
    }
  }
}
const isReactNative = typeof navigator !== "undefined" && typeof navigator.product === "string" && navigator.product.toLowerCase() === "reactnative";
class BaseWS extends Transport {
  get name() {
    return "websocket";
  }
  doOpen() {
    const uri = this.uri();
    const protocols = this.opts.protocols;
    const opts = isReactNative ? {} : pick(this.opts, "agent", "perMessageDeflate", "pfx", "key", "passphrase", "cert", "ca", "ciphers", "rejectUnauthorized", "localAddress", "protocolVersion", "origin", "maxPayload", "family", "checkServerIdentity");
    if (this.opts.extraHeaders) {
      opts.headers = Object.assign({}, this.opts.extraHeaders);
    }
    try {
      this.ws = this.createSocket(uri, protocols, opts);
    } catch (err) {
      return this.emitReserved("error", err);
    }
    this.ws.binaryType = this.socket.binaryType;
    this.addEventListeners();
  }
  /**
   * Adds event listeners to the socket
   *
   * @private
   */
  addEventListeners() {
    this.ws.onopen = () => {
      if (this.opts.autoUnref) {
        this.ws._socket.unref();
      }
      this.onOpen();
    };
    this.ws.onclose = (closeEvent) => this.onClose({
      description: "websocket connection closed",
      context: closeEvent
    });
    this.ws.onmessage = (ev) => this.onData(ev.data);
    this.ws.onerror = (e) => this.onError("websocket error", e);
  }
  write(packets) {
    this.writable = false;
    for (let i = 0; i < packets.length; i++) {
      const packet = packets[i];
      const lastPacket = i === packets.length - 1;
      encodePacket(packet, this.supportsBinary, (data2) => {
        try {
          this.doWrite(packet, data2);
        } catch (e) {
        }
        if (lastPacket) {
          nextTick(() => {
            this.writable = true;
            this.emitReserved("drain");
          }, this.setTimeoutFn);
        }
      });
    }
  }
  doClose() {
    if (typeof this.ws !== "undefined") {
      this.ws.onerror = () => {
      };
      this.ws.close();
      this.ws = null;
    }
  }
  /**
   * Generates uri for connection.
   *
   * @private
   */
  uri() {
    const schema = this.opts.secure ? "wss" : "ws";
    const query = this.query || {};
    if (this.opts.timestampRequests) {
      query[this.opts.timestampParam] = randomString();
    }
    if (!this.supportsBinary) {
      query.b64 = 1;
    }
    return this.createUri(schema, query);
  }
}
const WebSocketCtor = globalThisShim.WebSocket || globalThisShim.MozWebSocket;
class WS extends BaseWS {
  createSocket(uri, protocols, opts) {
    return !isReactNative ? protocols ? new WebSocketCtor(uri, protocols) : new WebSocketCtor(uri) : new WebSocketCtor(uri, protocols, opts);
  }
  doWrite(_packet, data2) {
    this.ws.send(data2);
  }
}
class WT extends Transport {
  get name() {
    return "webtransport";
  }
  doOpen() {
    try {
      this._transport = new WebTransport(this.createUri("https"), this.opts.transportOptions[this.name]);
    } catch (err) {
      return this.emitReserved("error", err);
    }
    this._transport.closed.then(() => {
      this.onClose();
    }).catch((err) => {
      this.onError("webtransport error", err);
    });
    this._transport.ready.then(() => {
      this._transport.createBidirectionalStream().then((stream) => {
        const decoderStream = createPacketDecoderStream(Number.MAX_SAFE_INTEGER, this.socket.binaryType);
        const reader = stream.readable.pipeThrough(decoderStream).getReader();
        const encoderStream = createPacketEncoderStream();
        encoderStream.readable.pipeTo(stream.writable);
        this._writer = encoderStream.writable.getWriter();
        const read2 = () => {
          reader.read().then(({ done: done2, value: value2 }) => {
            if (done2) {
              return;
            }
            this.onPacket(value2);
            read2();
          }).catch((err) => {
          });
        };
        read2();
        const packet = { type: "open" };
        if (this.query.sid) {
          packet.data = `{"sid":"${this.query.sid}"}`;
        }
        this._writer.write(packet).then(() => this.onOpen());
      });
    });
  }
  write(packets) {
    this.writable = false;
    for (let i = 0; i < packets.length; i++) {
      const packet = packets[i];
      const lastPacket = i === packets.length - 1;
      this._writer.write(packet).then(() => {
        if (lastPacket) {
          nextTick(() => {
            this.writable = true;
            this.emitReserved("drain");
          }, this.setTimeoutFn);
        }
      });
    }
  }
  doClose() {
    var _a2;
    (_a2 = this._transport) === null || _a2 === void 0 ? void 0 : _a2.close();
  }
}
const transports = {
  websocket: WS,
  webtransport: WT,
  polling: XHR
};
const re = /^(?:(?![^:@\/?#]+:[^:@\/]*@)(http|https|ws|wss):\/\/)?((?:(([^:@\/?#]*)(?::([^:@\/?#]*))?)?@)?((?:[a-f0-9]{0,4}:){2,7}[a-f0-9]{0,4}|[^:\/?#]*)(?::(\d*))?)(((\/(?:[^?#](?![^?#\/]*\.[^?#\/.]+(?:[?#]|$)))*\/?)?([^?#\/]*))(?:\?([^#]*))?(?:#(.*))?)/;
const parts = [
  "source",
  "protocol",
  "authority",
  "userInfo",
  "user",
  "password",
  "host",
  "port",
  "relative",
  "path",
  "directory",
  "file",
  "query",
  "anchor"
];
function parse(str) {
  if (str.length > 8e3) {
    throw "URI too long";
  }
  const src = str, b = str.indexOf("["), e = str.indexOf("]");
  if (b != -1 && e != -1) {
    str = str.substring(0, b) + str.substring(b, e).replace(/:/g, ";") + str.substring(e, str.length);
  }
  let m = re.exec(str || ""), uri = {}, i = 14;
  while (i--) {
    uri[parts[i]] = m[i] || "";
  }
  if (b != -1 && e != -1) {
    uri.source = src;
    uri.host = uri.host.substring(1, uri.host.length - 1).replace(/;/g, ":");
    uri.authority = uri.authority.replace("[", "").replace("]", "").replace(/;/g, ":");
    uri.ipv6uri = true;
  }
  uri.pathNames = pathNames(uri, uri["path"]);
  uri.queryKey = queryKey(uri, uri["query"]);
  return uri;
}
function pathNames(obj, path) {
  const regx = /\/{2,9}/g, names = path.replace(regx, "/").split("/");
  if (path.slice(0, 1) == "/" || path.length === 0) {
    names.splice(0, 1);
  }
  if (path.slice(-1) == "/") {
    names.splice(names.length - 1, 1);
  }
  return names;
}
function queryKey(uri, query) {
  const data2 = {};
  query.replace(/(?:^|&)([^&=]*)=?([^&]*)/g, function($0, $1, $2) {
    if ($1) {
      data2[$1] = $2;
    }
  });
  return data2;
}
const withEventListeners = typeof addEventListener === "function" && typeof removeEventListener === "function";
const OFFLINE_EVENT_LISTENERS = [];
const MAX_TIMER_DELAY = 2147483647;
if (withEventListeners) {
  addEventListener("offline", () => {
    OFFLINE_EVENT_LISTENERS.forEach((listener) => listener());
  }, false);
}
let Socket$1 = class Socket extends Emitter {
  constructor(uri, opts = {}) {
    var _a2, _b2;
    super();
    this.binaryType = defaultBinaryType;
    this.writeBuffer = [];
    this._prevBufferLen = 0;
    this._upgrades = [];
    this._pingInterval = -1;
    this._pingTimeout = -1;
    this._maxPayload = -1;
    this._pingTimeoutTime = Infinity;
    if (uri && "object" === typeof uri) {
      opts = uri;
      uri = null;
    }
    if (uri) {
      const parsedUri = parse(uri);
      opts.hostname = parsedUri.host;
      opts.secure = parsedUri.protocol === "https" || parsedUri.protocol === "wss";
      opts.port = parsedUri.port;
      if (parsedUri.query)
        opts.query = parsedUri.query;
    } else if (opts.host) {
      opts.hostname = parse(opts.host).host;
    }
    installTimerFunctions(this, opts);
    this.secure = null != opts.secure ? opts.secure : typeof location !== "undefined" && "https:" === location.protocol;
    if (opts.hostname && !opts.port) {
      opts.port = this.secure ? "443" : "80";
    }
    this.hostname = opts.hostname || (typeof location !== "undefined" ? location.hostname : "localhost");
    this.port = opts.port || (typeof location !== "undefined" && location.port ? location.port : this.secure ? "443" : "80");
    if (opts.transportImplementations && opts.transports) {
      throw new Error("specifying both 'transportImplementations' and 'transports' options is not supported");
    }
    if (opts.transportImplementations || ((_a2 = opts.transports) === null || _a2 === void 0 ? void 0 : _a2.length) && typeof opts.transports[0] === "function") {
      this.transports = [];
      this._transportsByName = /* @__PURE__ */ Object.create(null);
      ((_b2 = opts.transportImplementations) !== null && _b2 !== void 0 ? _b2 : opts.transports).forEach((t) => {
        const transportName = t.prototype.name;
        this.transports.push(transportName);
        this._transportsByName[transportName] = t;
      });
    } else {
      this.transports = opts.transports ? [...opts.transports] : ["polling", "websocket", "webtransport"];
      this._transportsByName = transports;
    }
    this.opts = Object.assign({
      path: "/engine.io",
      agent: false,
      withCredentials: false,
      upgrade: true,
      timestampParam: "t",
      rememberUpgrade: false,
      addTrailingSlash: true,
      rejectUnauthorized: true,
      perMessageDeflate: {
        threshold: 1024
      },
      transportOptions: {},
      closeOnBeforeunload: false
    }, opts);
    this.opts.path = this.opts.path.replace(/\/$/, "") + (this.opts.addTrailingSlash ? "/" : "");
    if (typeof this.opts.query === "string") {
      this.opts.query = decode(this.opts.query);
    }
    if (withEventListeners) {
      if (this.opts.closeOnBeforeunload) {
        this._beforeunloadEventListener = () => {
          if (this.transport) {
            this.transport.removeAllListeners();
            this.transport.close();
          }
        };
        addEventListener("beforeunload", this._beforeunloadEventListener, false);
      }
      if (this.hostname !== "localhost") {
        this._offlineEventListener = () => {
          this._onClose("transport close", {
            description: "network connection lost"
          });
        };
        OFFLINE_EVENT_LISTENERS.push(this._offlineEventListener);
      }
    }
    if (this.opts.withCredentials) {
      this._cookieJar = createCookieJar();
    }
    this._open();
  }
  /**
   * Creates transport of the given type.
   *
   * @param {String} name - transport name
   * @return {Transport}
   * @private
   */
  createTransport(name) {
    const query = Object.assign({}, this.opts.query);
    query.EIO = protocol;
    query.transport = name;
    if (this.id)
      query.sid = this.id;
    const opts = Object.assign({}, this.opts, {
      query,
      socket: this,
      hostname: this.hostname,
      secure: this.secure,
      port: this.port
    }, this.opts.transportOptions[name]);
    return new this._transportsByName[name](opts);
  }
  /**
   * Initializes transport to use and starts probe.
   *
   * @private
   */
  _open() {
    if (this.transports.length === 0) {
      this.setTimeoutFn(() => {
        this.emitReserved("error", "No transports available");
      }, 0);
      return;
    }
    const transportName = this.opts.rememberUpgrade && Socket.priorWebsocketSuccess && this.transports.indexOf("websocket") !== -1 ? "websocket" : this.transports[0];
    this.readyState = "opening";
    const transport = this.createTransport(transportName);
    transport.open();
    this.setTransport(transport);
  }
  /**
   * Sets the current transport. Disables the existing one (if any).
   *
   * @private
   */
  setTransport(transport) {
    if (this.transport) {
      this.transport.removeAllListeners();
    }
    this.transport = transport;
    transport.on("drain", this._onDrain.bind(this)).on("packet", this._onPacket.bind(this)).on("error", this._onError.bind(this)).on("close", (reason) => this._onClose("transport close", reason));
  }
  /**
   * Probes a transport.
   *
   * @param {String} name - transport name
   * @private
   */
  _probe(name) {
    let transport = this.createTransport(name);
    let failed = false;
    Socket.priorWebsocketSuccess = false;
    const onTransportOpen = () => {
      if (failed)
        return;
      transport.send([{ type: "ping", data: "probe" }]);
      transport.once("packet", (msg) => {
        if (failed)
          return;
        if ("pong" === msg.type && "probe" === msg.data) {
          this.upgrading = true;
          this.emitReserved("upgrading", transport);
          if (!transport)
            return;
          Socket.priorWebsocketSuccess = "websocket" === transport.name;
          this.transport.pause(() => {
            if (failed)
              return;
            if ("closed" === this.readyState)
              return;
            cleanup();
            this.setTransport(transport);
            transport.send([{ type: "upgrade" }]);
            this.upgrading = false;
            this.emitReserved("upgrade", transport);
            transport = null;
            this.flush();
          });
        } else {
          const err = new Error("probe error");
          err.transport = transport.name;
          freezeTransport();
          this.emitReserved("upgradeError", err);
        }
      });
    };
    function freezeTransport() {
      if (failed)
        return;
      failed = true;
      cleanup();
      transport.close();
      transport = null;
    }
    const onerror = (err) => {
      const error = new Error("probe error: " + err);
      error.transport = transport.name;
      freezeTransport();
      this.emitReserved("upgradeError", error);
    };
    function onTransportClose() {
      onerror("transport closed");
    }
    function onclose() {
      onerror("socket closed");
    }
    function onupgrade(to) {
      if (transport && to.name !== transport.name) {
        freezeTransport();
      }
    }
    const cleanup = () => {
      transport.removeListener("open", onTransportOpen);
      transport.removeListener("error", onerror);
      transport.removeListener("close", onTransportClose);
      this.off("close", onclose);
      this.off("upgrading", onupgrade);
    };
    transport.once("open", onTransportOpen);
    transport.once("error", onerror);
    transport.once("close", onTransportClose);
    this.once("close", onclose);
    this.once("upgrading", onupgrade);
    if (this._upgrades.indexOf("webtransport") !== -1 && name !== "webtransport") {
      this.setTimeoutFn(() => {
        if (!failed) {
          transport.open();
        }
      }, 200);
    } else {
      transport.open();
    }
  }
  /**
   * Called when connection is deemed open.
   *
   * @private
   */
  onOpen() {
    if (this.readyState === "closing" && this.writeBuffer.length === 0) {
      return this._doClose();
    }
    this.readyState = "open";
    Socket.priorWebsocketSuccess = "websocket" === this.transport.name;
    this.emitReserved("open");
    this.flush();
    if ("open" === this.readyState && this.opts.upgrade) {
      for (let i = 0; i < this._upgrades.length; i++) {
        this._probe(this._upgrades[i]);
      }
    }
  }
  /**
   * Handles a packet.
   *
   * @private
   */
  _onPacket(packet) {
    if ("opening" === this.readyState || "open" === this.readyState || "closing" === this.readyState) {
      this.emitReserved("packet", packet);
      this.emitReserved("heartbeat");
      switch (packet.type) {
        case "open":
          this.onHandshake(JSON.parse(packet.data));
          break;
        case "ping":
          this._sendPacket("pong");
          this.emitReserved("ping");
          this.emitReserved("pong");
          this._resetPingTimeout();
          break;
        case "error":
          const err = new Error("server error");
          err.code = packet.data;
          this._onError(err);
          break;
        case "message":
          this.emitReserved("data", packet.data);
          this.emitReserved("message", packet.data);
          break;
      }
    }
  }
  /**
   * Called upon handshake completion.
   *
   * @param {Object} data - handshake obj
   * @private
   */
  onHandshake(data2) {
    this.emitReserved("handshake", data2);
    this.id = data2.sid;
    this.transport.query.sid = data2.sid;
    this._upgrades = this._filterUpgrades(data2.upgrades);
    this._pingInterval = data2.pingInterval;
    this._pingTimeout = data2.pingTimeout;
    this._maxPayload = data2.maxPayload;
    this.onOpen();
    if ("closed" === this.readyState)
      return;
    this._resetPingTimeout();
  }
  /**
   * Sets and resets ping timeout timer based on server pings.
   *
   * @private
   */
  _resetPingTimeout() {
    this.clearTimeoutFn(this._pingTimeoutTimer);
    const delay = Math.min(this._pingInterval + this._pingTimeout, MAX_TIMER_DELAY);
    this._pingTimeoutTime = Date.now() + delay;
    this._pingTimeoutTimer = this.setTimeoutFn(() => {
      this._onClose("ping timeout");
    }, delay);
    if (this.opts.autoUnref) {
      this._pingTimeoutTimer.unref();
    }
  }
  /**
   * Called on `drain` event
   *
   * @private
   */
  _onDrain() {
    this.writeBuffer.splice(0, this._prevBufferLen);
    this._prevBufferLen = 0;
    if (0 === this.writeBuffer.length) {
      this.emitReserved("drain");
    } else {
      this.flush();
    }
  }
  /**
   * Flush write buffers.
   *
   * @private
   */
  flush() {
    if ("closed" !== this.readyState && this.transport.writable && !this.upgrading && this.writeBuffer.length) {
      const packets = this._getWritablePackets();
      this.transport.send(packets);
      this._prevBufferLen = packets.length;
      this.emitReserved("flush");
    }
  }
  /**
   * Ensure the encoded size of the writeBuffer is below the maxPayload value sent by the server (only for HTTP
   * long-polling)
   *
   * @private
   */
  _getWritablePackets() {
    const shouldCheckPayloadSize = this._maxPayload && this.transport.name === "polling" && this.writeBuffer.length > 1;
    if (!shouldCheckPayloadSize) {
      return this.writeBuffer;
    }
    let payloadSize = 1;
    for (let i = 0; i < this.writeBuffer.length; i++) {
      const data2 = this.writeBuffer[i].data;
      if (data2) {
        payloadSize += byteLength(data2);
      }
      if (i > 0 && payloadSize > this._maxPayload) {
        return this.writeBuffer.slice(0, i);
      }
      payloadSize += 2;
    }
    return this.writeBuffer;
  }
  /**
   * Checks whether the heartbeat timer has expired but the socket has not yet been notified.
   *
   * Note: this method is private for now because it does not really fit the WebSocket API, but if we put it in the
   * `write()` method then the message would not be buffered by the Socket.IO client.
   *
   * @return {boolean}
   * @private
   */
  /* private */
  _hasPingExpired() {
    if (!this._pingTimeoutTime)
      return true;
    const hasExpired = Date.now() > this._pingTimeoutTime;
    if (hasExpired) {
      this._pingTimeoutTime = 0;
      nextTick(() => {
        this._onClose("ping timeout");
      }, this.setTimeoutFn);
    }
    return hasExpired;
  }
  write(msg, options, fn) {
    this._sendPacket("message", msg, options, fn);
    return this;
  }
  send(msg, options, fn) {
    this._sendPacket("message", msg, options, fn);
    return this;
  }
  /**
   * Sends a packet.
   *
   * @param {String} type - packet type.
   * @param {String} data.
   * @param {Object} options.
   * @param {Function} fn - callback function.
   * @private
   */
  _sendPacket(type, data2, options, fn) {
    if ("function" === typeof data2) {
      fn = data2;
      data2 = void 0;
    }
    if ("function" === typeof options) {
      fn = options;
      options = {};
    }
    if ("closing" === this.readyState || "closed" === this.readyState) {
      return;
    }
    options = options || {};
    options.compress = false !== options.compress;
    const packet = {
      type,
      data: data2,
      options
    };
    this.emitReserved("packetCreate", packet);
    this.writeBuffer.push(packet);
    if (fn)
      this.once("flush", fn);
    this.flush();
  }
  /**
   * Closes the connection.
   */
  close() {
    const cleanupAndClose = () => {
      this.off("upgrade", cleanupAndClose);
      this.off("upgradeError", cleanupAndClose);
      this._doClose();
    };
    const waitForUpgrade = () => {
      this.once("upgrade", cleanupAndClose);
      this.once("upgradeError", cleanupAndClose);
    };
    if ("opening" === this.readyState || "open" === this.readyState) {
      const wasOpening = this.readyState === "opening";
      this.readyState = "closing";
      if (this.writeBuffer.length) {
        this.once("drain", () => {
          if (this.upgrading) {
            waitForUpgrade();
          } else {
            this._doClose();
          }
        });
      } else if (this.upgrading) {
        waitForUpgrade();
      } else if (wasOpening) ;
      else {
        this._doClose();
      }
    }
    return this;
  }
  /**
   * Internal close logic - closes the transport and notifies listeners.
   *
   * @private
   */
  _doClose() {
    this._onClose("forced close");
  }
  /**
   * Called upon transport error
   *
   * @private
   */
  _onError(err) {
    Socket.priorWebsocketSuccess = false;
    if (this.readyState === "closing") {
      return this._doClose();
    }
    if (this.opts.tryAllTransports && this.transports.length > 1 && this.readyState === "opening") {
      this.transports.shift();
      return this._open();
    }
    this.emitReserved("error", err);
    this._onClose("transport error", err);
  }
  /**
   * Called upon transport close.
   *
   * @private
   */
  _onClose(reason, description) {
    if ("opening" === this.readyState || "open" === this.readyState || "closing" === this.readyState) {
      this.clearTimeoutFn(this._pingTimeoutTimer);
      this.transport.removeAllListeners("close");
      this.transport.close();
      this.transport.removeAllListeners();
      if (withEventListeners) {
        if (this._beforeunloadEventListener) {
          removeEventListener("beforeunload", this._beforeunloadEventListener, false);
        }
        if (this._offlineEventListener) {
          const i = OFFLINE_EVENT_LISTENERS.indexOf(this._offlineEventListener);
          if (i !== -1) {
            OFFLINE_EVENT_LISTENERS.splice(i, 1);
          }
        }
      }
      this.readyState = "closed";
      this.id = null;
      this.emitReserved("close", reason, description);
      this.writeBuffer = [];
      this._prevBufferLen = 0;
    }
  }
  /**
   * Filters upgrades, returning only those matching client transports.
   *
   * @param {Array} upgrades - server upgrades
   * @private
   */
  _filterUpgrades(upgrades) {
    const filteredUpgrades = [];
    for (let i = 0; i < upgrades.length; i++) {
      if (~this.transports.indexOf(upgrades[i]))
        filteredUpgrades.push(upgrades[i]);
    }
    return filteredUpgrades;
  }
};
Socket$1.protocol = protocol;
function url(uri, path = "", loc) {
  let obj = uri;
  loc = loc || typeof location !== "undefined" && location;
  if (null == uri)
    uri = loc.protocol + "//" + loc.host;
  if (typeof uri === "string") {
    if ("/" === uri.charAt(0)) {
      if ("/" === uri.charAt(1)) {
        uri = loc.protocol + uri;
      } else {
        uri = loc.host + uri;
      }
    }
    if (!/^(https?|wss?):\/\//.test(uri)) {
      if ("undefined" !== typeof loc) {
        uri = loc.protocol + "//" + uri;
      } else {
        uri = "https://" + uri;
      }
    }
    obj = parse(uri);
  }
  if (!obj.port) {
    if (/^(http|ws)$/.test(obj.protocol)) {
      obj.port = "80";
    } else if (/^(http|ws)s$/.test(obj.protocol)) {
      obj.port = "443";
    }
  }
  obj.path = obj.path || "/";
  const ipv6 = obj.host.indexOf(":") !== -1;
  const host = ipv6 ? "[" + obj.host + "]" : obj.host;
  obj.id = obj.protocol + "://" + host + ":" + obj.port + path;
  obj.href = obj.protocol + "://" + host + (loc && loc.port === obj.port ? "" : ":" + obj.port);
  return obj;
}
const withNativeArrayBuffer = typeof ArrayBuffer === "function";
const isView = (obj) => {
  return typeof ArrayBuffer.isView === "function" ? ArrayBuffer.isView(obj) : obj.buffer instanceof ArrayBuffer;
};
const toString = Object.prototype.toString;
const withNativeBlob = typeof Blob === "function" || typeof Blob !== "undefined" && toString.call(Blob) === "[object BlobConstructor]";
const withNativeFile = typeof File === "function" || typeof File !== "undefined" && toString.call(File) === "[object FileConstructor]";
function isBinary(obj) {
  return withNativeArrayBuffer && (obj instanceof ArrayBuffer || isView(obj)) || withNativeBlob && obj instanceof Blob || withNativeFile && obj instanceof File;
}
function hasBinary(obj, toJSON) {
  if (!obj || typeof obj !== "object") {
    return false;
  }
  if (Array.isArray(obj)) {
    for (let i = 0, l = obj.length; i < l; i++) {
      if (hasBinary(obj[i])) {
        return true;
      }
    }
    return false;
  }
  if (isBinary(obj)) {
    return true;
  }
  if (obj.toJSON && typeof obj.toJSON === "function" && arguments.length === 1) {
    return hasBinary(obj.toJSON(), true);
  }
  for (const key in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, key) && hasBinary(obj[key])) {
      return true;
    }
  }
  return false;
}
function deconstructPacket(packet) {
  const buffers = [];
  const packetData = packet.data;
  const pack = packet;
  pack.data = _deconstructPacket(packetData, buffers);
  pack.attachments = buffers.length;
  return { packet: pack, buffers };
}
function _deconstructPacket(data2, buffers, toJSON) {
  if (!data2)
    return data2;
  if (isBinary(data2)) {
    const placeholder = { _placeholder: true, num: buffers.length };
    buffers.push(data2);
    return placeholder;
  } else if (Array.isArray(data2)) {
    const newData = new Array(data2.length);
    for (let i = 0; i < data2.length; i++) {
      newData[i] = _deconstructPacket(data2[i], buffers);
    }
    return newData;
  } else if (typeof data2 === "object" && !(data2 instanceof Date)) {
    if (data2.toJSON && typeof data2.toJSON === "function" && !toJSON) {
      return _deconstructPacket(data2.toJSON(), buffers, true);
    }
    const newData = {};
    for (const key in data2) {
      if (Object.prototype.hasOwnProperty.call(data2, key)) {
        newData[key] = _deconstructPacket(data2[key], buffers);
      }
    }
    return newData;
  }
  return data2;
}
function reconstructPacket(packet, buffers) {
  packet.data = _reconstructPacket(packet.data, buffers);
  delete packet.attachments;
  return packet;
}
function _reconstructPacket(data2, buffers) {
  if (!data2)
    return data2;
  if (data2 && data2._placeholder === true) {
    const isIndexValid = typeof data2.num === "number" && data2.num >= 0 && data2.num < buffers.length;
    if (isIndexValid) {
      return buffers[data2.num];
    } else {
      throw new Error("illegal attachments");
    }
  } else if (Array.isArray(data2)) {
    for (let i = 0; i < data2.length; i++) {
      data2[i] = _reconstructPacket(data2[i], buffers);
    }
  } else if (typeof data2 === "object") {
    for (const key in data2) {
      if (Object.prototype.hasOwnProperty.call(data2, key)) {
        data2[key] = _reconstructPacket(data2[key], buffers);
      }
    }
  }
  return data2;
}
const RESERVED_EVENTS$1 = [
  "connect",
  // used on the client side
  "connect_error",
  // used on the client side
  "disconnect",
  // used on both sides
  "disconnecting",
  // used on the server side
  "newListener",
  // used by the Node.js EventEmitter
  "removeListener"
  // used by the Node.js EventEmitter
];
var PacketType;
(function(PacketType2) {
  PacketType2[PacketType2["CONNECT"] = 0] = "CONNECT";
  PacketType2[PacketType2["DISCONNECT"] = 1] = "DISCONNECT";
  PacketType2[PacketType2["EVENT"] = 2] = "EVENT";
  PacketType2[PacketType2["ACK"] = 3] = "ACK";
  PacketType2[PacketType2["CONNECT_ERROR"] = 4] = "CONNECT_ERROR";
  PacketType2[PacketType2["BINARY_EVENT"] = 5] = "BINARY_EVENT";
  PacketType2[PacketType2["BINARY_ACK"] = 6] = "BINARY_ACK";
})(PacketType || (PacketType = {}));
class Encoder {
  /**
   * Encoder constructor
   *
   * @param {function} replacer - custom replacer to pass down to JSON.parse
   */
  constructor(replacer) {
    this.replacer = replacer;
  }
  /**
   * Encode a packet as a single string if non-binary, or as a
   * buffer sequence, depending on packet type.
   *
   * @param {Object} obj - packet object
   */
  encode(obj) {
    if (obj.type === PacketType.EVENT || obj.type === PacketType.ACK) {
      if (hasBinary(obj)) {
        return this.encodeAsBinary({
          type: obj.type === PacketType.EVENT ? PacketType.BINARY_EVENT : PacketType.BINARY_ACK,
          nsp: obj.nsp,
          data: obj.data,
          id: obj.id
        });
      }
    }
    return [this.encodeAsString(obj)];
  }
  /**
   * Encode packet as string.
   */
  encodeAsString(obj) {
    let str = "" + obj.type;
    if (obj.type === PacketType.BINARY_EVENT || obj.type === PacketType.BINARY_ACK) {
      str += obj.attachments + "-";
    }
    if (obj.nsp && "/" !== obj.nsp) {
      str += obj.nsp + ",";
    }
    if (null != obj.id) {
      str += obj.id;
    }
    if (null != obj.data) {
      str += JSON.stringify(obj.data, this.replacer);
    }
    return str;
  }
  /**
   * Encode packet as 'buffer sequence' by removing blobs, and
   * deconstructing packet into object with placeholders and
   * a list of buffers.
   */
  encodeAsBinary(obj) {
    const deconstruction = deconstructPacket(obj);
    const pack = this.encodeAsString(deconstruction.packet);
    const buffers = deconstruction.buffers;
    buffers.unshift(pack);
    return buffers;
  }
}
class Decoder extends Emitter {
  /**
   * Decoder constructor
   */
  constructor(opts) {
    super();
    this.opts = Object.assign({
      reviver: void 0,
      maxAttachments: 10
    }, typeof opts === "function" ? { reviver: opts } : opts);
  }
  /**
   * Decodes an encoded packet string into packet JSON.
   *
   * @param {String} obj - encoded packet
   */
  add(obj) {
    let packet;
    if (typeof obj === "string") {
      if (this.reconstructor) {
        throw new Error("got plaintext data when reconstructing a packet");
      }
      packet = this.decodeString(obj);
      const isBinaryEvent = packet.type === PacketType.BINARY_EVENT;
      if (isBinaryEvent || packet.type === PacketType.BINARY_ACK) {
        packet.type = isBinaryEvent ? PacketType.EVENT : PacketType.ACK;
        this.reconstructor = new BinaryReconstructor(packet);
      } else {
        super.emitReserved("decoded", packet);
      }
    } else if (isBinary(obj) || obj.base64) {
      if (!this.reconstructor) {
        throw new Error("got binary data when not reconstructing a packet");
      } else {
        packet = this.reconstructor.takeBinaryData(obj);
        if (packet) {
          this.reconstructor = null;
          super.emitReserved("decoded", packet);
        }
      }
    } else {
      throw new Error("Unknown type: " + obj);
    }
  }
  /**
   * Decode a packet String (JSON data)
   *
   * @param {String} str
   * @return {Object} packet
   */
  decodeString(str) {
    let i = 0;
    const p = {
      type: Number(str.charAt(0))
    };
    if (PacketType[p.type] === void 0) {
      throw new Error("unknown packet type " + p.type);
    }
    if (p.type === PacketType.BINARY_EVENT || p.type === PacketType.BINARY_ACK) {
      const start = i + 1;
      while (str.charAt(++i) !== "-" && i != str.length) {
      }
      const buf = str.substring(start, i);
      if (buf != Number(buf) || str.charAt(i) !== "-") {
        throw new Error("Illegal attachments");
      }
      const n = Number(buf);
      if (!isInteger(n) || n < 1) {
        throw new Error("Illegal attachments");
      } else if (n > this.opts.maxAttachments) {
        throw new Error("too many attachments");
      }
      p.attachments = n;
    }
    if ("/" === str.charAt(i + 1)) {
      const start = i + 1;
      while (++i) {
        const c = str.charAt(i);
        if ("," === c)
          break;
        if (i === str.length)
          break;
      }
      p.nsp = str.substring(start, i);
    } else {
      p.nsp = "/";
    }
    const next2 = str.charAt(i + 1);
    if ("" !== next2 && Number(next2) == next2) {
      const start = i + 1;
      while (++i) {
        const c = str.charAt(i);
        if (null == c || Number(c) != c) {
          --i;
          break;
        }
        if (i === str.length)
          break;
      }
      p.id = Number(str.substring(start, i + 1));
    }
    if (str.charAt(++i)) {
      const payload = this.tryParse(str.substr(i));
      if (Decoder.isPayloadValid(p.type, payload)) {
        p.data = payload;
      } else {
        throw new Error("invalid payload");
      }
    }
    return p;
  }
  tryParse(str) {
    try {
      return JSON.parse(str, this.opts.reviver);
    } catch (e) {
      return false;
    }
  }
  static isPayloadValid(type, payload) {
    switch (type) {
      case PacketType.CONNECT:
        return isObject$1(payload);
      case PacketType.DISCONNECT:
        return payload === void 0;
      case PacketType.CONNECT_ERROR:
        return typeof payload === "string" || isObject$1(payload);
      case PacketType.EVENT:
      case PacketType.BINARY_EVENT:
        return Array.isArray(payload) && (typeof payload[0] === "number" || typeof payload[0] === "string" && RESERVED_EVENTS$1.indexOf(payload[0]) === -1);
      case PacketType.ACK:
      case PacketType.BINARY_ACK:
        return Array.isArray(payload);
    }
  }
  /**
   * Deallocates a parser's resources
   */
  destroy() {
    if (this.reconstructor) {
      this.reconstructor.finishedReconstruction();
      this.reconstructor = null;
    }
  }
}
class BinaryReconstructor {
  constructor(packet) {
    this.packet = packet;
    this.buffers = [];
    this.reconPack = packet;
  }
  /**
   * Method to be called when binary data received from connection
   * after a BINARY_EVENT packet.
   *
   * @param {Buffer | ArrayBuffer} binData - the raw binary data received
   * @return {null | Object} returns null if more binary data is expected or
   *   a reconstructed packet object if all buffers have been received.
   */
  takeBinaryData(binData) {
    this.buffers.push(binData);
    if (this.buffers.length === this.reconPack.attachments) {
      const packet = reconstructPacket(this.reconPack, this.buffers);
      this.finishedReconstruction();
      return packet;
    }
    return null;
  }
  /**
   * Cleans up binary packet reconstruction variables.
   */
  finishedReconstruction() {
    this.reconPack = null;
    this.buffers = [];
  }
}
const isInteger = Number.isInteger || function(value2) {
  return typeof value2 === "number" && isFinite(value2) && Math.floor(value2) === value2;
};
function isObject$1(value2) {
  return Object.prototype.toString.call(value2) === "[object Object]";
}
const parser = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  Decoder,
  Encoder,
  get PacketType() {
    return PacketType;
  }
}, Symbol.toStringTag, { value: "Module" }));
function on(obj, ev, fn) {
  obj.on(ev, fn);
  return function subDestroy() {
    obj.off(ev, fn);
  };
}
const RESERVED_EVENTS = Object.freeze({
  connect: 1,
  connect_error: 1,
  disconnect: 1,
  disconnecting: 1,
  // EventEmitter reserved events: https://nodejs.org/api/events.html#events_event_newlistener
  newListener: 1,
  removeListener: 1
});
class Socket2 extends Emitter {
  /**
   * `Socket` constructor.
   */
  constructor(io, nsp, opts) {
    super();
    this.connected = false;
    this.recovered = false;
    this.receiveBuffer = [];
    this.sendBuffer = [];
    this._queue = [];
    this._queueSeq = 0;
    this.ids = 0;
    this.acks = {};
    this.flags = {};
    this.io = io;
    this.nsp = nsp;
    if (opts && opts.auth) {
      this.auth = opts.auth;
    }
    this._opts = Object.assign({}, opts);
    if (this.io._autoConnect)
      this.open();
  }
  /**
   * Whether the socket is currently disconnected
   *
   * @example
   * const socket = io();
   *
   * socket.on("connect", () => {
   *   console.log(socket.disconnected); // false
   * });
   *
   * socket.on("disconnect", () => {
   *   console.log(socket.disconnected); // true
   * });
   */
  get disconnected() {
    return !this.connected;
  }
  /**
   * Subscribe to open, close and packet events
   *
   * @private
   */
  subEvents() {
    if (this.subs)
      return;
    const io = this.io;
    this.subs = [
      on(io, "open", this.onopen.bind(this)),
      on(io, "packet", this.onpacket.bind(this)),
      on(io, "error", this.onerror.bind(this)),
      on(io, "close", this.onclose.bind(this))
    ];
  }
  /**
   * Whether the Socket will try to reconnect when its Manager connects or reconnects.
   *
   * @example
   * const socket = io();
   *
   * console.log(socket.active); // true
   *
   * socket.on("disconnect", (reason) => {
   *   if (reason === "io server disconnect") {
   *     // the disconnection was initiated by the server, you need to manually reconnect
   *     console.log(socket.active); // false
   *   }
   *   // else the socket will automatically try to reconnect
   *   console.log(socket.active); // true
   * });
   */
  get active() {
    return !!this.subs;
  }
  /**
   * "Opens" the socket.
   *
   * @example
   * const socket = io({
   *   autoConnect: false
   * });
   *
   * socket.connect();
   */
  connect() {
    if (this.connected)
      return this;
    this.subEvents();
    if (!this.io["_reconnecting"])
      this.io.open();
    if ("open" === this.io._readyState)
      this.onopen();
    return this;
  }
  /**
   * Alias for {@link connect()}.
   */
  open() {
    return this.connect();
  }
  /**
   * Sends a `message` event.
   *
   * This method mimics the WebSocket.send() method.
   *
   * @see https://developer.mozilla.org/en-US/docs/Web/API/WebSocket/send
   *
   * @example
   * socket.send("hello");
   *
   * // this is equivalent to
   * socket.emit("message", "hello");
   *
   * @return self
   */
  send(...args) {
    args.unshift("message");
    this.emit.apply(this, args);
    return this;
  }
  /**
   * Override `emit`.
   * If the event is in `events`, it's emitted normally.
   *
   * @example
   * socket.emit("hello", "world");
   *
   * // all serializable datastructures are supported (no need to call JSON.stringify)
   * socket.emit("hello", 1, "2", { 3: ["4"], 5: Uint8Array.from([6]) });
   *
   * // with an acknowledgement from the server
   * socket.emit("hello", "world", (val) => {
   *   // ...
   * });
   *
   * @return self
   */
  emit(ev, ...args) {
    var _a2, _b2, _c;
    if (RESERVED_EVENTS.hasOwnProperty(ev)) {
      throw new Error('"' + ev.toString() + '" is a reserved event name');
    }
    args.unshift(ev);
    if (this._opts.retries && !this.flags.fromQueue && !this.flags.volatile) {
      this._addToQueue(args);
      return this;
    }
    const packet = {
      type: PacketType.EVENT,
      data: args
    };
    packet.options = {};
    packet.options.compress = this.flags.compress !== false;
    if ("function" === typeof args[args.length - 1]) {
      const id = this.ids++;
      const ack = args.pop();
      this._registerAckCallback(id, ack);
      packet.id = id;
    }
    const isTransportWritable = (_b2 = (_a2 = this.io.engine) === null || _a2 === void 0 ? void 0 : _a2.transport) === null || _b2 === void 0 ? void 0 : _b2.writable;
    const isConnected = this.connected && !((_c = this.io.engine) === null || _c === void 0 ? void 0 : _c._hasPingExpired());
    const discardPacket = this.flags.volatile && !isTransportWritable;
    if (discardPacket) ;
    else if (isConnected) {
      this.notifyOutgoingListeners(packet);
      this.packet(packet);
    } else {
      this.sendBuffer.push(packet);
    }
    this.flags = {};
    return this;
  }
  /**
   * @private
   */
  _registerAckCallback(id, ack) {
    var _a2;
    const timeout = (_a2 = this.flags.timeout) !== null && _a2 !== void 0 ? _a2 : this._opts.ackTimeout;
    if (timeout === void 0) {
      this.acks[id] = ack;
      return;
    }
    const timer2 = this.io.setTimeoutFn(() => {
      delete this.acks[id];
      for (let i = 0; i < this.sendBuffer.length; i++) {
        if (this.sendBuffer[i].id === id) {
          this.sendBuffer.splice(i, 1);
        }
      }
      ack.call(this, new Error("operation has timed out"));
    }, timeout);
    const fn = (...args) => {
      this.io.clearTimeoutFn(timer2);
      ack.apply(this, args);
    };
    fn.withError = true;
    this.acks[id] = fn;
  }
  /**
   * Emits an event and waits for an acknowledgement
   *
   * @example
   * // without timeout
   * const response = await socket.emitWithAck("hello", "world");
   *
   * // with a specific timeout
   * try {
   *   const response = await socket.timeout(1000).emitWithAck("hello", "world");
   * } catch (err) {
   *   // the server did not acknowledge the event in the given delay
   * }
   *
   * @return a Promise that will be fulfilled when the server acknowledges the event
   */
  emitWithAck(ev, ...args) {
    return new Promise((resolve, reject) => {
      const fn = (arg1, arg2) => {
        return arg1 ? reject(arg1) : resolve(arg2);
      };
      fn.withError = true;
      args.push(fn);
      this.emit(ev, ...args);
    });
  }
  /**
   * Add the packet to the queue.
   * @param args
   * @private
   */
  _addToQueue(args) {
    let ack;
    if (typeof args[args.length - 1] === "function") {
      ack = args.pop();
    }
    const packet = {
      id: this._queueSeq++,
      tryCount: 0,
      pending: false,
      args,
      flags: Object.assign({ fromQueue: true }, this.flags)
    };
    args.push((err, ...responseArgs) => {
      if (packet !== this._queue[0]) ;
      const hasError = err !== null;
      if (hasError) {
        if (packet.tryCount > this._opts.retries) {
          this._queue.shift();
          if (ack) {
            ack(err);
          }
        }
      } else {
        this._queue.shift();
        if (ack) {
          ack(null, ...responseArgs);
        }
      }
      packet.pending = false;
      return this._drainQueue();
    });
    this._queue.push(packet);
    this._drainQueue();
  }
  /**
   * Send the first packet of the queue, and wait for an acknowledgement from the server.
   * @param force - whether to resend a packet that has not been acknowledged yet
   *
   * @private
   */
  _drainQueue(force = false) {
    if (!this.connected || this._queue.length === 0) {
      return;
    }
    const packet = this._queue[0];
    if (packet.pending && !force) {
      return;
    }
    packet.pending = true;
    packet.tryCount++;
    this.flags = packet.flags;
    this.emit.apply(this, packet.args);
  }
  /**
   * Sends a packet.
   *
   * @param packet
   * @private
   */
  packet(packet) {
    packet.nsp = this.nsp;
    this.io._packet(packet);
  }
  /**
   * Called upon engine `open`.
   *
   * @private
   */
  onopen() {
    if (typeof this.auth == "function") {
      this.auth((data2) => {
        this._sendConnectPacket(data2);
      });
    } else {
      this._sendConnectPacket(this.auth);
    }
  }
  /**
   * Sends a CONNECT packet to initiate the Socket.IO session.
   *
   * @param data
   * @private
   */
  _sendConnectPacket(data2) {
    this.packet({
      type: PacketType.CONNECT,
      data: this._pid ? Object.assign({ pid: this._pid, offset: this._lastOffset }, data2) : data2
    });
  }
  /**
   * Called upon engine or manager `error`.
   *
   * @param err
   * @private
   */
  onerror(err) {
    if (!this.connected) {
      this.emitReserved("connect_error", err);
    }
  }
  /**
   * Called upon engine `close`.
   *
   * @param reason
   * @param description
   * @private
   */
  onclose(reason, description) {
    this.connected = false;
    delete this.id;
    this.emitReserved("disconnect", reason, description);
    this._clearAcks();
  }
  /**
   * Clears the acknowledgement handlers upon disconnection, since the client will never receive an acknowledgement from
   * the server.
   *
   * @private
   */
  _clearAcks() {
    Object.keys(this.acks).forEach((id) => {
      const isBuffered = this.sendBuffer.some((packet) => String(packet.id) === id);
      if (!isBuffered) {
        const ack = this.acks[id];
        delete this.acks[id];
        if (ack.withError) {
          ack.call(this, new Error("socket has been disconnected"));
        }
      }
    });
  }
  /**
   * Called with socket packet.
   *
   * @param packet
   * @private
   */
  onpacket(packet) {
    const sameNamespace = packet.nsp === this.nsp;
    if (!sameNamespace)
      return;
    switch (packet.type) {
      case PacketType.CONNECT:
        if (packet.data && packet.data.sid) {
          this.onconnect(packet.data.sid, packet.data.pid);
        } else {
          this.emitReserved("connect_error", new Error("It seems you are trying to reach a Socket.IO server in v2.x with a v3.x client, but they are not compatible (more information here: https://socket.io/docs/v3/migrating-from-2-x-to-3-0/)"));
        }
        break;
      case PacketType.EVENT:
      case PacketType.BINARY_EVENT:
        this.onevent(packet);
        break;
      case PacketType.ACK:
      case PacketType.BINARY_ACK:
        this.onack(packet);
        break;
      case PacketType.DISCONNECT:
        this.ondisconnect();
        break;
      case PacketType.CONNECT_ERROR:
        this.destroy();
        const err = new Error(packet.data.message);
        err.data = packet.data.data;
        this.emitReserved("connect_error", err);
        break;
    }
  }
  /**
   * Called upon a server event.
   *
   * @param packet
   * @private
   */
  onevent(packet) {
    const args = packet.data || [];
    if (null != packet.id) {
      args.push(this.ack(packet.id));
    }
    if (this.connected) {
      this.emitEvent(args);
    } else {
      this.receiveBuffer.push(Object.freeze(args));
    }
  }
  emitEvent(args) {
    if (this._anyListeners && this._anyListeners.length) {
      const listeners = this._anyListeners.slice();
      for (const listener of listeners) {
        listener.apply(this, args);
      }
    }
    super.emit.apply(this, args);
    if (this._pid && args.length && typeof args[args.length - 1] === "string") {
      this._lastOffset = args[args.length - 1];
    }
  }
  /**
   * Produces an ack callback to emit with an event.
   *
   * @private
   */
  ack(id) {
    const self2 = this;
    let sent = false;
    return function(...args) {
      if (sent)
        return;
      sent = true;
      self2.packet({
        type: PacketType.ACK,
        id,
        data: args
      });
    };
  }
  /**
   * Called upon a server acknowledgement.
   *
   * @param packet
   * @private
   */
  onack(packet) {
    const ack = this.acks[packet.id];
    if (typeof ack !== "function") {
      return;
    }
    delete this.acks[packet.id];
    if (ack.withError) {
      packet.data.unshift(null);
    }
    ack.apply(this, packet.data);
  }
  /**
   * Called upon server connect.
   *
   * @private
   */
  onconnect(id, pid) {
    this.id = id;
    this.recovered = pid && this._pid === pid;
    this._pid = pid;
    this.connected = true;
    this.emitBuffered();
    this._drainQueue(true);
    this.emitReserved("connect");
  }
  /**
   * Emit buffered events (received and emitted).
   *
   * @private
   */
  emitBuffered() {
    this.receiveBuffer.forEach((args) => this.emitEvent(args));
    this.receiveBuffer = [];
    this.sendBuffer.forEach((packet) => {
      this.notifyOutgoingListeners(packet);
      this.packet(packet);
    });
    this.sendBuffer = [];
  }
  /**
   * Called upon server disconnect.
   *
   * @private
   */
  ondisconnect() {
    this.destroy();
    this.onclose("io server disconnect");
  }
  /**
   * Called upon forced client/server side disconnections,
   * this method ensures the manager stops tracking us and
   * that reconnections don't get triggered for this.
   *
   * @private
   */
  destroy() {
    if (this.subs) {
      this.subs.forEach((subDestroy) => subDestroy());
      this.subs = void 0;
    }
    this.io["_destroy"](this);
  }
  /**
   * Disconnects the socket manually. In that case, the socket will not try to reconnect.
   *
   * If this is the last active Socket instance of the {@link Manager}, the low-level connection will be closed.
   *
   * @example
   * const socket = io();
   *
   * socket.on("disconnect", (reason) => {
   *   // console.log(reason); prints "io client disconnect"
   * });
   *
   * socket.disconnect();
   *
   * @return self
   */
  disconnect() {
    if (this.connected) {
      this.packet({ type: PacketType.DISCONNECT });
    }
    this.destroy();
    if (this.connected) {
      this.onclose("io client disconnect");
    }
    return this;
  }
  /**
   * Alias for {@link disconnect()}.
   *
   * @return self
   */
  close() {
    return this.disconnect();
  }
  /**
   * Sets the compress flag.
   *
   * @example
   * socket.compress(false).emit("hello");
   *
   * @param compress - if `true`, compresses the sending data
   * @return self
   */
  compress(compress) {
    this.flags.compress = compress;
    return this;
  }
  /**
   * Sets a modifier for a subsequent event emission that the event message will be dropped when this socket is not
   * ready to send messages.
   *
   * @example
   * socket.volatile.emit("hello"); // the server may or may not receive it
   *
   * @returns self
   */
  get volatile() {
    this.flags.volatile = true;
    return this;
  }
  /**
   * Sets a modifier for a subsequent event emission that the callback will be called with an error when the
   * given number of milliseconds have elapsed without an acknowledgement from the server:
   *
   * @example
   * socket.timeout(5000).emit("my-event", (err) => {
   *   if (err) {
   *     // the server did not acknowledge the event in the given delay
   *   }
   * });
   *
   * @returns self
   */
  timeout(timeout) {
    this.flags.timeout = timeout;
    return this;
  }
  /**
   * Adds a listener that will be fired when any event is emitted. The event name is passed as the first argument to the
   * callback.
   *
   * @example
   * socket.onAny((event, ...args) => {
   *   console.log(`got ${event}`);
   * });
   *
   * @param listener
   */
  onAny(listener) {
    this._anyListeners = this._anyListeners || [];
    this._anyListeners.push(listener);
    return this;
  }
  /**
   * Adds a listener that will be fired when any event is emitted. The event name is passed as the first argument to the
   * callback. The listener is added to the beginning of the listeners array.
   *
   * @example
   * socket.prependAny((event, ...args) => {
   *   console.log(`got event ${event}`);
   * });
   *
   * @param listener
   */
  prependAny(listener) {
    this._anyListeners = this._anyListeners || [];
    this._anyListeners.unshift(listener);
    return this;
  }
  /**
   * Removes the listener that will be fired when any event is emitted.
   *
   * @example
   * const catchAllListener = (event, ...args) => {
   *   console.log(`got event ${event}`);
   * }
   *
   * socket.onAny(catchAllListener);
   *
   * // remove a specific listener
   * socket.offAny(catchAllListener);
   *
   * // or remove all listeners
   * socket.offAny();
   *
   * @param listener
   */
  offAny(listener) {
    if (!this._anyListeners) {
      return this;
    }
    if (listener) {
      const listeners = this._anyListeners;
      for (let i = 0; i < listeners.length; i++) {
        if (listener === listeners[i]) {
          listeners.splice(i, 1);
          return this;
        }
      }
    } else {
      this._anyListeners = [];
    }
    return this;
  }
  /**
   * Returns an array of listeners that are listening for any event that is specified. This array can be manipulated,
   * e.g. to remove listeners.
   */
  listenersAny() {
    return this._anyListeners || [];
  }
  /**
   * Adds a listener that will be fired when any event is emitted. The event name is passed as the first argument to the
   * callback.
   *
   * Note: acknowledgements sent to the server are not included.
   *
   * @example
   * socket.onAnyOutgoing((event, ...args) => {
   *   console.log(`sent event ${event}`);
   * });
   *
   * @param listener
   */
  onAnyOutgoing(listener) {
    this._anyOutgoingListeners = this._anyOutgoingListeners || [];
    this._anyOutgoingListeners.push(listener);
    return this;
  }
  /**
   * Adds a listener that will be fired when any event is emitted. The event name is passed as the first argument to the
   * callback. The listener is added to the beginning of the listeners array.
   *
   * Note: acknowledgements sent to the server are not included.
   *
   * @example
   * socket.prependAnyOutgoing((event, ...args) => {
   *   console.log(`sent event ${event}`);
   * });
   *
   * @param listener
   */
  prependAnyOutgoing(listener) {
    this._anyOutgoingListeners = this._anyOutgoingListeners || [];
    this._anyOutgoingListeners.unshift(listener);
    return this;
  }
  /**
   * Removes the listener that will be fired when any event is emitted.
   *
   * @example
   * const catchAllListener = (event, ...args) => {
   *   console.log(`sent event ${event}`);
   * }
   *
   * socket.onAnyOutgoing(catchAllListener);
   *
   * // remove a specific listener
   * socket.offAnyOutgoing(catchAllListener);
   *
   * // or remove all listeners
   * socket.offAnyOutgoing();
   *
   * @param [listener] - the catch-all listener (optional)
   */
  offAnyOutgoing(listener) {
    if (!this._anyOutgoingListeners) {
      return this;
    }
    if (listener) {
      const listeners = this._anyOutgoingListeners;
      for (let i = 0; i < listeners.length; i++) {
        if (listener === listeners[i]) {
          listeners.splice(i, 1);
          return this;
        }
      }
    } else {
      this._anyOutgoingListeners = [];
    }
    return this;
  }
  /**
   * Returns an array of listeners that are listening for any event that is specified. This array can be manipulated,
   * e.g. to remove listeners.
   */
  listenersAnyOutgoing() {
    return this._anyOutgoingListeners || [];
  }
  /**
   * Notify the listeners for each packet sent
   *
   * @param packet
   *
   * @private
   */
  notifyOutgoingListeners(packet) {
    if (this._anyOutgoingListeners && this._anyOutgoingListeners.length) {
      const listeners = this._anyOutgoingListeners.slice();
      for (const listener of listeners) {
        listener.apply(this, packet.data);
      }
    }
  }
}
function Backoff(opts) {
  opts = opts || {};
  this.ms = opts.min || 100;
  this.max = opts.max || 1e4;
  this.factor = opts.factor || 2;
  this.jitter = opts.jitter > 0 && opts.jitter <= 1 ? opts.jitter : 0;
  this.attempts = 0;
}
Backoff.prototype.duration = function() {
  var ms = this.ms * Math.pow(this.factor, this.attempts++);
  if (this.jitter) {
    var rand = Math.random();
    var deviation = Math.floor(rand * this.jitter * ms);
    ms = (Math.floor(rand * 10) & 1) == 0 ? ms - deviation : ms + deviation;
  }
  return Math.min(ms, this.max) | 0;
};
Backoff.prototype.reset = function() {
  this.attempts = 0;
};
Backoff.prototype.setMin = function(min) {
  this.ms = min;
};
Backoff.prototype.setMax = function(max) {
  this.max = max;
};
Backoff.prototype.setJitter = function(jitter) {
  this.jitter = jitter;
};
class Manager extends Emitter {
  constructor(uri, opts) {
    var _a2;
    super();
    this.nsps = {};
    this.subs = [];
    if (uri && "object" === typeof uri) {
      opts = uri;
      uri = void 0;
    }
    opts = opts || {};
    opts.path = opts.path || "/socket.io";
    this.opts = opts;
    installTimerFunctions(this, opts);
    this.reconnection(opts.reconnection !== false);
    this.reconnectionAttempts(opts.reconnectionAttempts || Infinity);
    this.reconnectionDelay(opts.reconnectionDelay || 1e3);
    this.reconnectionDelayMax(opts.reconnectionDelayMax || 5e3);
    this.randomizationFactor((_a2 = opts.randomizationFactor) !== null && _a2 !== void 0 ? _a2 : 0.5);
    this.backoff = new Backoff({
      min: this.reconnectionDelay(),
      max: this.reconnectionDelayMax(),
      jitter: this.randomizationFactor()
    });
    this.timeout(null == opts.timeout ? 2e4 : opts.timeout);
    this._readyState = "closed";
    this.uri = uri;
    const _parser = opts.parser || parser;
    this.encoder = new _parser.Encoder();
    this.decoder = new _parser.Decoder();
    this._autoConnect = opts.autoConnect !== false;
    if (this._autoConnect)
      this.open();
  }
  reconnection(v) {
    if (!arguments.length)
      return this._reconnection;
    this._reconnection = !!v;
    if (!v) {
      this.skipReconnect = true;
    }
    return this;
  }
  reconnectionAttempts(v) {
    if (v === void 0)
      return this._reconnectionAttempts;
    this._reconnectionAttempts = v;
    return this;
  }
  reconnectionDelay(v) {
    var _a2;
    if (v === void 0)
      return this._reconnectionDelay;
    this._reconnectionDelay = v;
    (_a2 = this.backoff) === null || _a2 === void 0 ? void 0 : _a2.setMin(v);
    return this;
  }
  randomizationFactor(v) {
    var _a2;
    if (v === void 0)
      return this._randomizationFactor;
    this._randomizationFactor = v;
    (_a2 = this.backoff) === null || _a2 === void 0 ? void 0 : _a2.setJitter(v);
    return this;
  }
  reconnectionDelayMax(v) {
    var _a2;
    if (v === void 0)
      return this._reconnectionDelayMax;
    this._reconnectionDelayMax = v;
    (_a2 = this.backoff) === null || _a2 === void 0 ? void 0 : _a2.setMax(v);
    return this;
  }
  timeout(v) {
    if (!arguments.length)
      return this._timeout;
    this._timeout = v;
    return this;
  }
  /**
   * Starts trying to reconnect if reconnection is enabled and we have not
   * started reconnecting yet
   *
   * @private
   */
  maybeReconnectOnOpen() {
    if (!this._reconnecting && this._reconnection && this.backoff.attempts === 0) {
      this.reconnect();
    }
  }
  /**
   * Sets the current transport `socket`.
   *
   * @param {Function} fn - optional, callback
   * @return self
   * @public
   */
  open(fn) {
    if (~this._readyState.indexOf("open"))
      return this;
    this.engine = new Socket$1(this.uri, this.opts);
    const socket2 = this.engine;
    const self2 = this;
    this._readyState = "opening";
    this.skipReconnect = false;
    const openSubDestroy = on(socket2, "open", function() {
      self2.onopen();
      fn && fn();
    });
    const onError = (err) => {
      this.cleanup();
      this._readyState = "closed";
      this.emitReserved("error", err);
      if (fn) {
        fn(err);
      } else {
        this.maybeReconnectOnOpen();
      }
    };
    const errorSub = on(socket2, "error", onError);
    if (false !== this._timeout) {
      const timeout = this._timeout;
      const timer2 = this.setTimeoutFn(() => {
        openSubDestroy();
        onError(new Error("timeout"));
        socket2.close();
      }, timeout);
      if (this.opts.autoUnref) {
        timer2.unref();
      }
      this.subs.push(() => {
        this.clearTimeoutFn(timer2);
      });
    }
    this.subs.push(openSubDestroy);
    this.subs.push(errorSub);
    return this;
  }
  /**
   * Alias for open()
   *
   * @return self
   * @public
   */
  connect(fn) {
    return this.open(fn);
  }
  /**
   * Called upon transport open.
   *
   * @private
   */
  onopen() {
    this.cleanup();
    this._readyState = "open";
    this.emitReserved("open");
    const socket2 = this.engine;
    this.subs.push(
      on(socket2, "ping", this.onping.bind(this)),
      on(socket2, "data", this.ondata.bind(this)),
      on(socket2, "error", this.onerror.bind(this)),
      on(socket2, "close", this.onclose.bind(this)),
      // @ts-ignore
      on(this.decoder, "decoded", this.ondecoded.bind(this))
    );
  }
  /**
   * Called upon a ping.
   *
   * @private
   */
  onping() {
    this.emitReserved("ping");
  }
  /**
   * Called with data.
   *
   * @private
   */
  ondata(data2) {
    try {
      this.decoder.add(data2);
    } catch (e) {
      this.onclose("parse error", e);
    }
  }
  /**
   * Called when parser fully decodes a packet.
   *
   * @private
   */
  ondecoded(packet) {
    nextTick(() => {
      this.emitReserved("packet", packet);
    }, this.setTimeoutFn);
  }
  /**
   * Called upon socket error.
   *
   * @private
   */
  onerror(err) {
    this.emitReserved("error", err);
  }
  /**
   * Creates a new socket for the given `nsp`.
   *
   * @return {Socket}
   * @public
   */
  socket(nsp, opts) {
    let socket2 = this.nsps[nsp];
    if (!socket2) {
      socket2 = new Socket2(this, nsp, opts);
      this.nsps[nsp] = socket2;
    } else if (this._autoConnect && !socket2.active) {
      socket2.connect();
    }
    return socket2;
  }
  /**
   * Called upon a socket close.
   *
   * @param socket
   * @private
   */
  _destroy(socket2) {
    const nsps = Object.keys(this.nsps);
    for (const nsp of nsps) {
      const socket3 = this.nsps[nsp];
      if (socket3.active) {
        return;
      }
    }
    this._close();
  }
  /**
   * Writes a packet.
   *
   * @param packet
   * @private
   */
  _packet(packet) {
    const encodedPackets = this.encoder.encode(packet);
    for (let i = 0; i < encodedPackets.length; i++) {
      this.engine.write(encodedPackets[i], packet.options);
    }
  }
  /**
   * Clean up transport subscriptions and packet buffer.
   *
   * @private
   */
  cleanup() {
    this.subs.forEach((subDestroy) => subDestroy());
    this.subs.length = 0;
    this.decoder.destroy();
  }
  /**
   * Close the current socket.
   *
   * @private
   */
  _close() {
    this.skipReconnect = true;
    this._reconnecting = false;
    this.onclose("forced close");
  }
  /**
   * Alias for close()
   *
   * @private
   */
  disconnect() {
    return this._close();
  }
  /**
   * Called when:
   *
   * - the low-level engine is closed
   * - the parser encountered a badly formatted packet
   * - all sockets are disconnected
   *
   * @private
   */
  onclose(reason, description) {
    var _a2;
    this.cleanup();
    (_a2 = this.engine) === null || _a2 === void 0 ? void 0 : _a2.close();
    this.backoff.reset();
    this._readyState = "closed";
    this.emitReserved("close", reason, description);
    if (this._reconnection && !this.skipReconnect) {
      this.reconnect();
    }
  }
  /**
   * Attempt a reconnection.
   *
   * @private
   */
  reconnect() {
    if (this._reconnecting || this.skipReconnect)
      return this;
    const self2 = this;
    if (this.backoff.attempts >= this._reconnectionAttempts) {
      this.backoff.reset();
      this.emitReserved("reconnect_failed");
      this._reconnecting = false;
    } else {
      const delay = this.backoff.duration();
      this._reconnecting = true;
      const timer2 = this.setTimeoutFn(() => {
        if (self2.skipReconnect)
          return;
        this.emitReserved("reconnect_attempt", self2.backoff.attempts);
        if (self2.skipReconnect)
          return;
        self2.open((err) => {
          if (err) {
            self2._reconnecting = false;
            self2.reconnect();
            this.emitReserved("reconnect_error", err);
          } else {
            self2.onreconnect();
          }
        });
      }, delay);
      if (this.opts.autoUnref) {
        timer2.unref();
      }
      this.subs.push(() => {
        this.clearTimeoutFn(timer2);
      });
    }
  }
  /**
   * Called upon successful reconnect.
   *
   * @private
   */
  onreconnect() {
    const attempt = this.backoff.attempts;
    this._reconnecting = false;
    this.backoff.reset();
    this.emitReserved("reconnect", attempt);
  }
}
const cache = {};
function lookup(uri, opts) {
  if (typeof uri === "object") {
    opts = uri;
    uri = void 0;
  }
  opts = opts || {};
  const parsed = url(uri, opts.path || "/socket.io");
  const source = parsed.source;
  const id = parsed.id;
  const path = parsed.path;
  const sameNamespace = cache[id] && path in cache[id]["nsps"];
  const newConnection = opts.forceNew || opts["force new connection"] || false === opts.multiplex || sameNamespace;
  let io;
  if (newConnection) {
    io = new Manager(source, opts);
  } else {
    if (!cache[id]) {
      cache[id] = new Manager(source, opts);
    }
    io = cache[id];
  }
  if (parsed.query && !opts.query) {
    opts.query = parsed.queryKey;
  }
  return io.socket(parsed.path, opts);
}
Object.assign(lookup, {
  Manager,
  Socket: Socket2,
  io: lookup,
  connect: lookup
});
const NATIVE_HASH_MAX = 32 * 1024 * 1024;
const HASH_SLICE = 10 * 1024 * 1024;
const K = Uint32Array.from([
  1116352408,
  1899447441,
  3049323471,
  3921009573,
  961987163,
  1508970993,
  2453635748,
  2870763221,
  3624381080,
  310598401,
  607225278,
  1426881987,
  1925078388,
  2162078206,
  2614888103,
  3248222580,
  3835390401,
  4022224774,
  264347078,
  604807628,
  770255983,
  1249150122,
  1555081692,
  1996064986,
  2554220882,
  2821834349,
  2952996808,
  3210313671,
  3336571891,
  3584528711,
  113926993,
  338241895,
  666307205,
  773529912,
  1294757372,
  1396182291,
  1695183700,
  1986661051,
  2177026350,
  2456956037,
  2730485921,
  2820302411,
  3259730800,
  3345764771,
  3516065817,
  3600352804,
  4094571909,
  275423344,
  430227734,
  506948616,
  659060556,
  883997877,
  958139571,
  1322822218,
  1537002063,
  1747873779,
  1955562222,
  2024104815,
  2227730452,
  2361852424,
  2428436474,
  2756734187,
  3204031479,
  3329325298
]);
const H0 = [1779033703, 3144134277, 1013904242, 2773480762, 1359893119, 2600822924, 528734635, 1541459225];
const rotr = (x, n) => x >>> n | x << 32 - n;
class Sha256 {
  constructor() {
    this.h = Uint32Array.from(H0);
    this.buf = new Uint8Array(64);
    this.bufLen = 0;
    this.total = 0;
    this.W = new Uint32Array(64);
  }
  update(data2) {
    this.total += data2.length;
    let i = 0;
    if (this.bufLen > 0) {
      const take = Math.min(64 - this.bufLen, data2.length);
      this.buf.set(data2.subarray(0, take), this.bufLen);
      this.bufLen += take;
      i = take;
      if (this.bufLen === 64) {
        this.compress(this.buf, 0);
        this.bufLen = 0;
      }
    }
    while (data2.length - i >= 64) {
      this.compress(data2, i);
      i += 64;
    }
    if (i < data2.length) {
      this.buf.set(data2.subarray(i), 0);
      this.bufLen = data2.length - i;
    }
    return this;
  }
  hex() {
    const bitLen = this.total * 8;
    const pad = new Uint8Array(128);
    pad[0] = 128;
    const padLen = this.bufLen < 56 ? 56 - this.bufLen : 120 - this.bufLen;
    const tail = new Uint8Array(padLen + 8);
    tail.set(pad.subarray(0, padLen), 0);
    const view = new DataView(tail.buffer);
    view.setUint32(padLen, Math.floor(bitLen / 4294967296));
    view.setUint32(padLen + 4, bitLen >>> 0);
    const saved = this.total;
    this.update(tail);
    this.total = saved;
    let out = "";
    for (const word of this.h) out += (word >>> 0).toString(16).padStart(8, "0");
    return out;
  }
  compress(b, o) {
    const W = this.W;
    for (let i = 0; i < 16; i++) {
      const p = o + i * 4;
      W[i] = (b[p] << 24 | b[p + 1] << 16 | b[p + 2] << 8 | b[p + 3]) >>> 0;
    }
    for (let i = 16; i < 64; i++) {
      const x = W[i - 15];
      const y = W[i - 2];
      const s0 = rotr(x, 7) ^ rotr(x, 18) ^ x >>> 3;
      const s1 = rotr(y, 17) ^ rotr(y, 19) ^ y >>> 10;
      W[i] = W[i - 16] + s0 + W[i - 7] + s1 >>> 0;
    }
    const h2 = this.h;
    let a = h2[0], bb = h2[1], c = h2[2], d = h2[3], e = h2[4], f = h2[5], g = h2[6], hh = h2[7];
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = e & f ^ ~e & g;
      const t1 = hh + S1 + ch + K[i] + W[i] >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = a & bb ^ a & c ^ bb & c;
      const t2 = S0 + maj >>> 0;
      hh = g;
      g = f;
      f = e;
      e = d + t1 >>> 0;
      d = c;
      c = bb;
      bb = a;
      a = t1 + t2 >>> 0;
    }
    h2[0] = h2[0] + a >>> 0;
    h2[1] = h2[1] + bb >>> 0;
    h2[2] = h2[2] + c >>> 0;
    h2[3] = h2[3] + d >>> 0;
    h2[4] = h2[4] + e >>> 0;
    h2[5] = h2[5] + f >>> 0;
    h2[6] = h2[6] + g >>> 0;
    h2[7] = h2[7] + hh >>> 0;
  }
}
const toHex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
async function fileId(blob) {
  let hash;
  if (blob.size <= NATIVE_HASH_MAX) {
    hash = toHex(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()));
  } else {
    const sha = new Sha256();
    for (let off = 0; off < blob.size; off += HASH_SLICE) {
      sha.update(new Uint8Array(await blob.slice(off, off + HASH_SLICE).arrayBuffer()));
    }
    hash = sha.hex();
  }
  return `${hash}_${blob.size}`;
}
const FORBIDDEN = /[<>:"/\\|?*]/g;
const CONTROL = /[\u0000-\u001f\u007f]/g;
function sanitizeName(name, max = 200) {
  const cleaned = String(name ?? "").replace(CONTROL, "").replace(FORBIDDEN, "").replace(/\s+/g, " ").trim();
  return (cleaned || "file").slice(0, max);
}
let worker;
let seq = 0;
const pending = /* @__PURE__ */ new Map();
function getWorker() {
  if (worker !== void 0) return worker;
  try {
    worker = new Worker(new URL(
      /* @vite-ignore */
      "/family/assets/hash.worker-_Q1bwr92.js",
      import.meta.url
    ), { type: "module" });
    worker.onmessage = (e) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.ok && e.data.fileId) p.resolve(e.data.fileId);
      else p.reject(new Error(e.data.error || "hash failed"));
    };
    worker.onerror = () => {
      for (const p of pending.values()) p.reject(new Error("hash worker crashed"));
      pending.clear();
      worker == null ? void 0 : worker.terminate();
      worker = void 0;
    };
  } catch {
    worker = null;
  }
  return worker;
}
function hashInWorker(blob) {
  const w = getWorker();
  if (!w) return Promise.reject(new Error("no worker"));
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage({ id, blob });
  });
}
async function hashBlob(blob) {
  if (blob.size <= NATIVE_HASH_MAX || typeof Worker === "undefined") return fileId(blob);
  try {
    return await hashInWorker(blob);
  } catch {
    return fileId(blob);
  }
}
const MSG = {
  UPLOAD_FULL: "UPLOAD_FULL",
  UPLOAD_METADATA: "UPLOAD_METADATA",
  UPLOAD_THUMBNAIL: "UPLOAD_THUMBNAIL",
  UPLOAD_CHUNK: "UPLOAD_CHUNK",
  UPLOAD_FINISHED: "UPLOAD_FINISHED",
  DOWNLOAD_CHUNK: "DOWNLOAD_CHUNK",
  DOWNLOAD_METADATA: "DOWNLOAD_METADATA",
  DOWNLOAD_THUMBNAIL: "DOWNLOAD_THUMBNAIL",
  DOWNLOAD_FINISHED: "DOWNLOAD_FINISHED",
  UNAVAILABLE: "UNAVAILABLE"
};
class ProtocolError extends Error {
  constructor(reason, message) {
    super(message ?? reason);
    this.reason = reason;
  }
}
const REQUEST_TIMEOUT_MS = 15e3;
const DEFAULT_CHUNK_KB = 256;
const DEFAULT_WINDOW = 4;
const DEFAULT_RETRY = { tries: 5, baseMs: 500 };
const isRetryable = (e) => e instanceof ProtocolError && (e.reason === "timeout" || e.reason === "disconnected");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const localResumeStore = {
  read() {
    try {
      return JSON.parse(localStorage.getItem("files:uploads") || "{}") || {};
    } catch {
      return {};
    }
  },
  write(v) {
    try {
      localStorage.setItem("files:uploads", JSON.stringify(v));
    } catch {
    }
  }
};
class Channel {
  constructor(transport, timeoutMs = REQUEST_TIMEOUT_MS) {
    this.transport = transport;
    this.timeoutMs = timeoutMs;
    this.waiters = /* @__PURE__ */ new Set();
    this.closed = false;
    this.seq = 0;
    this.off = transport.onMessage((m) => this.dispatch(m));
  }
  close() {
    this.closed = true;
    this.off();
    for (const w of this.waiters) {
      clearTimeout(w.timer);
      w.reject(new ProtocolError("closed"));
    }
    this.waiters.clear();
  }
  /**
   * Send one message and wait for its reply. Each request carries a request id (rid) that the server
   * echoes, so several requests for the same file can be in flight and each gets its own reply.
   */
  request(msg, accept) {
    if (this.closed) return Promise.reject(new ProtocolError("closed"));
    const rid = ++this.seq;
    return new Promise((resolve, reject) => {
      const waiter = {
        id: msg.id,
        rid,
        accept: [...accept, MSG.UNAVAILABLE],
        resolve,
        reject,
        timer: setTimeout(() => {
          this.waiters.delete(waiter);
          reject(new ProtocolError("timeout", `no reply to ${msg.type}`));
        }, this.timeoutMs)
      };
      this.waiters.add(waiter);
      this.transport.send({ ...msg, rid });
    });
  }
  /**
   * request() with retries on timeout or disconnect. Safe because every request is idempotent:
   * the server answers with its current state, so a repeat cannot duplicate or corrupt data.
   */
  async requestRetry(msg, accept, policy = DEFAULT_RETRY) {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.request(msg, accept);
      } catch (e) {
        if (!isRetryable(e) || attempt >= policy.tries) throw e;
        await sleep(policy.baseMs * 2 ** (attempt - 1));
      }
    }
  }
  /** Send without waiting (uploads: the server's ack comes back as its own message). */
  send(msg) {
    this.transport.send(msg);
  }
  dispatch(m) {
    for (const w of this.waiters) {
      if (w.id !== m.id || w.rid !== m.rid || !w.accept.includes(m.type)) continue;
      clearTimeout(w.timer);
      this.waiters.delete(w);
      if (m.type === MSG.UNAVAILABLE) w.reject(new ProtocolError(String(m.reason ?? "not-found")));
      else w.resolve(m);
      return;
    }
  }
}
async function upload(channel2, file, meta, opts = {}) {
  var _a2;
  const id = opts.id ?? await fileId(file);
  const size = file.size;
  const chunk = Math.max(1, opts.chunkKb ?? DEFAULT_CHUNK_KB) * 1024;
  const retry = opts.retry ?? DEFAULT_RETRY;
  const resume = opts.resume ?? localResumeStore;
  const remember = (on2) => {
    const all2 = resume.read();
    if (on2) all2[id] = { size, name: meta.name };
    else delete all2[id];
    resume.write(all2);
  };
  remember(true);
  const first = await channel2.requestRetry({ type: MSG.UPLOAD_FULL, id, size }, [MSG.UPLOAD_FINISHED, MSG.UPLOAD_CHUNK], retry);
  if (first.type === MSG.UPLOAD_FINISHED) {
    remember(false);
    (_a2 = opts.onProgress) == null ? void 0 : _a2.call(opts, size, size);
    return id;
  }
  const start = Number(first.offset) || 0;
  if (start === 0) {
    channel2.send({ type: MSG.UPLOAD_METADATA, id, meta: { ...meta, id, size } });
    if (opts.thumbnail) channel2.send({ type: MSG.UPLOAD_THUMBNAIL, id, data: await opts.thumbnail.arrayBuffer() });
  }
  await sendChunks(channel2, file, id, start, { chunk, window: opts.window ?? DEFAULT_WINDOW, retry, onProgress: opts.onProgress, signal: opts.signal });
  const done2 = await channel2.requestRetry({ type: MSG.UPLOAD_FINISHED, id }, [MSG.UPLOAD_FINISHED], retry);
  if (done2.type !== MSG.UPLOAD_FINISHED) throw new ProtocolError("bad-request");
  remember(false);
  return id;
}
async function sendChunks(channel2, file, id, start, o) {
  var _a2;
  const size = file.size;
  let done2 = start;
  let sendPos = start;
  let epoch = 0;
  let stopped = false;
  let failure = void 0;
  const inflight = /* @__PURE__ */ new Set();
  const launch = (off) => {
    const len = Math.min(o.chunk, size - off);
    const myEpoch = epoch;
    const p = (async () => {
      var _a3;
      const data2 = await file.slice(off, off + len).arrayBuffer();
      if (stopped) return;
      const ack = await channel2.requestRetry({ type: MSG.UPLOAD_CHUNK, id, offset: off, data: data2 }, [MSG.UPLOAD_CHUNK], o.retry);
      if (stopped || myEpoch !== epoch) return;
      const next2 = Number(ack.offset);
      if (!Number.isInteger(next2) || next2 < 0 || next2 > size) throw new ProtocolError("bad-request", "bad offset from server");
      if (next2 === off + len) {
        if (next2 > done2) done2 = next2;
      } else {
        epoch++;
        sendPos = next2;
        done2 = next2;
      }
      (_a3 = o.onProgress) == null ? void 0 : _a3.call(o, done2, size);
    })().catch((e) => {
      failure ?? (failure = e);
    }).finally(() => inflight.delete(p));
    inflight.add(p);
  };
  try {
    while (done2 < size) {
      if (failure !== void 0) throw failure;
      if ((_a2 = o.signal) == null ? void 0 : _a2.aborted) throw new ProtocolError("closed", "upload aborted");
      if (inflight.size === 0 && sendPos >= size) {
        epoch++;
        sendPos = done2;
      }
      while (inflight.size < o.window && sendPos < size) {
        const off = sendPos;
        sendPos += Math.min(o.chunk, size - off);
        launch(off);
      }
      if (inflight.size) await Promise.race([...inflight]);
    }
    if (failure !== void 0) throw failure;
  } finally {
    stopped = true;
    await Promise.allSettled([...inflight]);
  }
}
async function download(channel2, store2, id, opts = {}) {
  const cached = await store2.detail(id);
  if (cached.blob && cached.meta) return cached.meta;
  const retry = opts.retry ?? DEFAULT_RETRY;
  const metaReply = await channel2.requestRetry({ type: MSG.DOWNLOAD_METADATA, id }, [MSG.DOWNLOAD_METADATA], retry);
  const meta = metaReply.meta;
  if (!meta || typeof meta.size !== "number" || !Number.isSafeInteger(meta.size) || meta.size < 0) {
    throw new ProtocolError("bad-request", "bad metadata");
  }
  const chunk = Math.max(1, opts.chunkKb ?? DEFAULT_CHUNK_KB) * 1024;
  const parts2 = await fetchChunks(channel2, id, meta.size, { chunk, window: opts.window ?? DEFAULT_WINDOW, retry, onProgress: opts.onProgress, signal: opts.signal });
  const blob = new Blob(parts2, { type: meta.mime || "application/octet-stream" });
  if (await hashBlob(blob) !== id) throw new ProtocolError("hash-mismatch");
  await store2.finalizeWrite(id, blob, meta);
  return meta;
}
async function fetchChunks(channel2, id, size, o) {
  const count = Math.ceil(size / o.chunk);
  const parts2 = new Array(count);
  let nextIndex = 0;
  let received = 0;
  let failed = false;
  const worker2 = async () => {
    var _a2, _b2, _c;
    while (nextIndex < count && !failed) {
      const i = nextIndex++;
      if ((_a2 = o.signal) == null ? void 0 : _a2.aborted) throw new ProtocolError("closed", "download aborted");
      const off = i * o.chunk;
      const len = Math.min(o.chunk, size - off);
      const reply = await channel2.requestRetry({ type: MSG.DOWNLOAD_CHUNK, id, offset: off, chunkSize: o.chunk }, [MSG.DOWNLOAD_CHUNK, MSG.DOWNLOAD_FINISHED], o.retry);
      if ((_b2 = o.signal) == null ? void 0 : _b2.aborted) throw new ProtocolError("closed", "download aborted");
      if (reply.type !== MSG.DOWNLOAD_CHUNK || Number(reply.offset) !== off) throw new ProtocolError("bad-request", "unexpected chunk reply");
      const data2 = await toArrayBuffer(reply.data);
      if (data2.byteLength !== len) throw new ProtocolError("bad-request", "wrong chunk length");
      parts2[i] = data2;
      received += len;
      (_c = o.onProgress) == null ? void 0 : _c.call(o, received, size);
    }
  };
  await Promise.all(Array.from({ length: Math.min(o.window, count) }, () => worker2().catch((e) => {
    failed = true;
    throw e;
  })));
  return parts2;
}
async function toArrayBuffer(data2) {
  if (data2 instanceof ArrayBuffer) return data2;
  if (ArrayBuffer.isView(data2)) return data2.buffer.slice(data2.byteOffset, data2.byteOffset + data2.byteLength);
  if (typeof Blob !== "undefined" && data2 instanceof Blob) return data2.arrayBuffer();
  throw new ProtocolError("bad-request", "unexpected binary payload");
}
function socketTransport(socket2) {
  return {
    send: (msg) => socket2.emit("files:msg", msg),
    onMessage(cb) {
      const handler = (m) => cb(m);
      socket2.on("files:msg", handler);
      return () => socket2.off("files:msg", handler);
    }
  };
}
const key15 = (r, g, b) => r >> 3 << 10 | g >> 3 << 5 | b >> 3;
function buildPalette(frames, pixels, maxColors) {
  const hist = /* @__PURE__ */ new Map();
  const step = Math.max(1, Math.floor(pixels / 8e3));
  for (const f of frames) {
    for (let p = 0; p < pixels; p += step) {
      const i = p * 4;
      const k = key15(f[i], f[i + 1], f[i + 2]);
      hist.set(k, (hist.get(k) ?? 0) + 1);
    }
  }
  const all2 = [];
  for (const [k, n] of hist) all2.push({ r: k >> 10 & 31, g: k >> 5 & 31, b: k & 31, n });
  const range = (box2) => {
    let rMin = 31, rMax = 0, gMin = 31, gMax = 0, bMin = 31, bMax = 0, total = 0;
    for (const e of box2) {
      if (e.r < rMin) rMin = e.r;
      if (e.r > rMax) rMax = e.r;
      if (e.g < gMin) gMin = e.g;
      if (e.g > gMax) gMax = e.g;
      if (e.b < bMin) bMin = e.b;
      if (e.b > bMax) bMax = e.b;
      total += e.n;
    }
    const spans = [rMax - rMin, gMax - gMin, bMax - bMin];
    const channel2 = spans[0] >= spans[1] && spans[0] >= spans[2] ? "r" : spans[1] >= spans[2] ? "g" : "b";
    return { channel: channel2, span: Math.max(...spans), total };
  };
  const boxes = [all2];
  while (boxes.length < maxColors) {
    let best = -1;
    let bestScore = 0;
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].length < 2) continue;
      const { span, total: total2 } = range(boxes[i]);
      const score = span * total2;
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    if (best < 0) break;
    const box2 = boxes[best];
    const { channel: channel2, total } = range(box2);
    box2.sort((a, b) => a[channel2] - b[channel2]);
    let acc = 0;
    let cut2 = 1;
    for (let i = 0; i < box2.length - 1; i++) {
      acc += box2[i].n;
      cut2 = i + 1;
      if (acc * 2 >= total) break;
    }
    boxes.splice(best, 1, box2.slice(0, cut2), box2.slice(cut2));
  }
  const out = new Uint8Array(Math.max(boxes.length, 1) * 3);
  boxes.forEach((box2, i) => {
    let r = 0, g = 0, b = 0, n = 0;
    for (const e of box2) {
      r += e.r * e.n;
      g += e.g * e.n;
      b += e.b * e.n;
      n += e.n;
    }
    n = n || 1;
    out[i * 3] = Math.min(255, Math.round(r / n * 8 + 4));
    out[i * 3 + 1] = Math.min(255, Math.round(g / n * 8 + 4));
    out[i * 3 + 2] = Math.min(255, Math.round(b / n * 8 + 4));
  });
  return out;
}
function mapFrame(rgba, pixels, palette, cache2) {
  const n = palette.length / 3;
  const out = new Uint8Array(pixels);
  for (let p = 0; p < pixels; p++) {
    const i = p * 4;
    const k = key15(rgba[i], rgba[i + 1], rgba[i + 2]);
    let idx = cache2[k];
    if (idx < 0) {
      const r = (k >> 10 & 31) * 8 + 4;
      const g = (k >> 5 & 31) * 8 + 4;
      const b = (k & 31) * 8 + 4;
      let bestD = Infinity;
      idx = 0;
      for (let c = 0; c < n; c++) {
        const dr = palette[c * 3] - r;
        const dg = palette[c * 3 + 1] - g;
        const db = palette[c * 3 + 2] - b;
        const d = dr * dr + dg * dg + db * db;
        if (d < bestD) {
          bestD = d;
          idx = c;
        }
      }
      cache2[k] = idx;
    }
    out[p] = idx;
  }
  return out;
}
function lzwEncode(indices, minCodeSize) {
  const clear = 1 << minCodeSize;
  const eoi = clear + 1;
  const bytes = [];
  let cur = 0;
  let shift = 0;
  let size = minCodeSize + 1;
  let next2 = eoi + 1;
  let table = /* @__PURE__ */ new Map();
  const emit2 = (code) => {
    cur |= code << shift;
    shift += size;
    while (shift >= 8) {
      bytes.push(cur & 255);
      cur >>>= 8;
      shift -= 8;
    }
  };
  emit2(clear);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = prefix << 8 | k;
    const hit = table.get(key);
    if (hit !== void 0) {
      prefix = hit;
      continue;
    }
    emit2(prefix);
    if (next2 === 4096) {
      emit2(clear);
      next2 = eoi + 1;
      size = minCodeSize + 1;
      table = /* @__PURE__ */ new Map();
    } else {
      if (next2 >= 1 << size) size++;
      table.set(key, next2++);
    }
    prefix = k;
  }
  emit2(prefix);
  if (next2 < 4096 && next2 >= 1 << size && size < 12) size++;
  emit2(eoi);
  if (shift > 0) bytes.push(cur & 255);
  return bytes;
}
const u16 = (n) => [n & 255, n >> 8 & 255];
function encodeGif(frames, o) {
  const { width, height } = o;
  const pixels = width * height;
  if (!frames.length || width < 1 || height < 1 || width > 65535 || height > 65535) throw new Error("bad gif input");
  for (const f of frames) if (f.length < pixels * 4) throw new Error("frame too small");
  const palette = buildPalette(frames, pixels, Math.max(2, Math.min(256, o.maxColors)));
  const count = palette.length / 3;
  const bits = Math.max(1, Math.ceil(Math.log2(count)));
  const tableSize = 1 << bits;
  const minCode = Math.max(2, bits);
  const cache2 = new Int16Array(32768).fill(-1);
  const out = [];
  out.push(...[..."GIF89a"].map((c) => c.charCodeAt(0)));
  out.push(...u16(width), ...u16(height), 128 | 7 << 4 | bits - 1, 0, 0);
  for (let i = 0; i < tableSize * 3; i++) out.push(i < palette.length ? palette[i] : 0);
  out.push(33, 255, 11, ...[..."NETSCAPE2.0"].map((c) => c.charCodeAt(0)), 3, 1, 0, 0, 0);
  const delay = Math.max(2, Math.round(o.delayMs / 10));
  for (const f of frames) {
    out.push(33, 249, 4, 4, ...u16(delay), 0, 0);
    out.push(44, 0, 0, 0, 0, ...u16(width), ...u16(height), 0);
    out.push(minCode);
    const data2 = lzwEncode(mapFrame(f, pixels, palette, cache2), minCode);
    for (let i = 0; i < data2.length; i += 255) {
      const n = Math.min(255, data2.length - i);
      out.push(n);
      for (let j = 0; j < n; j++) out.push(data2[i + j]);
    }
    out.push(0);
  }
  out.push(59);
  return Uint8Array.from(out);
}
const THUMB_MAX_BYTES = 50 * 1024;
const THUMB_MIN_FILE_BYTES = 50 * 1024;
const GIF_FRAMES = 5;
const GIF_DELAY_MS = 700;
const MAKE_TIMEOUT_MS = 15e3;
function thumbKind(mime, size) {
  if (size <= THUMB_MIN_FILE_BYTES) return null;
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  return null;
}
function fitSize(w, h2, max) {
  if (w <= 0 || h2 <= 0) return { w: 1, h: 1 };
  const s = Math.min(1, max / Math.max(w, h2));
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h2 * s)) };
}
function frameTimes(duration, n) {
  if (!Number.isFinite(duration) || duration <= 0 || n < 1) return [];
  return Array.from({ length: n }, (_, i) => duration * (i + 0.5) / n);
}
function thumbBlob(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const gif = u.length > 3 && u[0] === 71 && u[1] === 73 && u[2] === 70 && u[3] === 56;
  return new Blob([u], { type: gif ? "image/gif" : "image/jpeg" });
}
const canvasBlob = (c, type, q) => new Promise((res) => c.toBlob(res, type, q));
function withTimeout(p, ms, onTimeout) {
  return new Promise((resolve) => {
    const t = setTimeout(() => (onTimeout(), resolve(null)), ms);
    p.then(
      (v) => (clearTimeout(t), resolve(v)),
      () => (clearTimeout(t), resolve(null))
    );
  });
}
async function makeThumbnail(file, mime = file.type) {
  const kind = thumbKind(mime, file.size);
  if (!kind || typeof document === "undefined") return null;
  let cancelled = false;
  const work = kind === "image" ? imageThumb(file, () => cancelled) : videoThumb(file, () => cancelled);
  return withTimeout(work, MAKE_TIMEOUT_MS, () => cancelled = true);
}
async function decodeImage(file) {
  try {
    if (typeof createImageBitmap === "function") {
      const bmp = await createImageBitmap(file);
      return { src: bmp, w: bmp.width, h: bmp.height, close: () => bmp.close() };
    }
  } catch {
  }
  const url2 = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url2;
    await img.decode();
    return { src: img, w: img.naturalWidth, h: img.naturalHeight, close: () => void 0 };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url2);
  }
}
async function imageThumb(file, cancelled) {
  const img = await decodeImage(file);
  if (!img || !img.w || !img.h) return null;
  try {
    for (const max of [320, 256, 192, 144, 96]) {
      const { w, h: h2 } = fitSize(img.w, img.h, max);
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h2;
      const ctx = c.getContext("2d");
      if (!ctx) return null;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, w, h2);
      ctx.drawImage(img.src, 0, 0, w, h2);
      for (const q of [0.72, 0.55, 0.4]) {
        if (cancelled()) return null;
        const b = await canvasBlob(c, "image/jpeg", q);
        if (b && b.size <= THUMB_MAX_BYTES) return b;
      }
    }
    return null;
  } finally {
    img.close();
  }
}
const once = (el, ok, ms) => new Promise((resolve, reject) => {
  const done2 = (fn) => () => (clearTimeout(t), el.removeEventListener(ok, onOk), el.removeEventListener("error", onErr), fn());
  const onOk = done2(resolve);
  const onErr = done2(() => reject(new Error("video error")));
  const t = setTimeout(done2(() => reject(new Error(`timeout waiting for ${ok}`))), ms);
  el.addEventListener(ok, onOk);
  el.addEventListener("error", onErr);
});
async function videoThumb(file, cancelled) {
  var _a2;
  const url2 = URL.createObjectURL(file);
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.preload = "auto";
  try {
    v.src = url2;
    await once(v, "loadedmetadata", 8e3);
    const times = frameTimes(v.duration, GIF_FRAMES);
    if (!times.length || !v.videoWidth || !v.videoHeight) return null;
    const base = fitSize(v.videoWidth, v.videoHeight, 192);
    const shots = [];
    for (const t of times) {
      if (cancelled()) return null;
      const seeked = once(v, "seeked", 5e3);
      v.currentTime = t;
      await seeked;
      const c = document.createElement("canvas");
      c.width = base.w;
      c.height = base.h;
      (_a2 = c.getContext("2d")) == null ? void 0 : _a2.drawImage(v, 0, 0, base.w, base.h);
      shots.push(c);
    }
    for (const [max, colors] of [[192, 64], [160, 64], [160, 32], [128, 32], [96, 32], [64, 32]]) {
      if (cancelled()) return null;
      const { w, h: h2 } = fitSize(base.w, base.h, max);
      const frames = shots.map((s) => {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h2;
        const ctx = c.getContext("2d", { willReadFrequently: true });
        ctx == null ? void 0 : ctx.drawImage(s, 0, 0, w, h2);
        return ctx ? ctx.getImageData(0, 0, w, h2).data : new Uint8ClampedArray(w * h2 * 4);
      });
      const gif = encodeGif(frames, { width: w, height: h2, delayMs: GIF_DELAY_MS, maxColors: colors });
      if (gif.length <= THUMB_MAX_BYTES) return thumbBlob(gif);
    }
    return null;
  } catch {
    return null;
  } finally {
    v.removeAttribute("src");
    v.load();
    URL.revokeObjectURL(url2);
  }
}
const CACHE_NAME = "files_cache";
const keys = {
  file: (id) => `files/${id}`,
  metadata: (id) => `files/${id}_metadata`,
  thumbnail: (id) => `files/${id}_thumbnail`,
  settings: () => "files/_settings"
};
class FileDetail {
  constructor(id, store2) {
    this.id = id;
    this.store = store2;
    this.blob = null;
    this.thumbnail = null;
    this.meta = null;
    this.loaded = false;
  }
  /**
   * Load from the cache on first use. isWrite=true also makes sure the entry exists in the
   * map, so callers can fill it in before FinalizeWrite.
   */
  async execute(isWrite = false) {
    if (!this.loaded) {
      this.loaded = true;
      const cache2 = await this.store.cache();
      if (cache2) {
        this.meta = await readJson(cache2, keys.metadata(this.id));
        this.blob = await readBlob(cache2, keys.file(this.id));
        this.thumbnail = await readBlob(cache2, keys.thumbnail(this.id));
      }
    }
    if (isWrite) this.store.details.set(this.id, this);
    return this;
  }
}
class FileStore {
  /**
   * @param open  opens the cache. Default: caches.open(CACHE_NAME). Tests pass a fake.
   */
  constructor(open = () => caches.open(CACHE_NAME)) {
    this.details = /* @__PURE__ */ new Map();
    this.storable = true;
    this.cacheP = open().catch(() => void 0);
  }
  cache() {
    return this.cacheP;
  }
  /** Storage on/off. When off, nothing is written to Cache Storage. */
  async setStorable(on2, base) {
    this.storable = on2;
    const cache2 = await this.cacheP;
    if (!cache2) return;
    const settings = { storable: on2, base };
    await cache2.put(keys.settings(), jsonResponse(settings));
  }
  isStorable() {
    return this.storable;
  }
  /** Get (or create) the in-memory entry for an id, loading it from the cache on first use. */
  async detail(id) {
    const existing = this.details.get(id);
    if (existing) return existing.execute(false);
    return new FileDetail(id, this).execute(false);
  }
  /**
   * Write a complete file. Only called once the bytes are fully received and verified.
   * Skipped when the cache already holds this id (same id = same bytes = no change).
   */
  async finalizeWrite(id, blob, meta, thumbnail) {
    const d = new FileDetail(id, this);
    d.loaded = true;
    d.blob = blob;
    d.meta = meta;
    d.thumbnail = thumbnail ?? null;
    this.details.set(id, d);
    if (!this.storable) return;
    const cache2 = await this.cacheP;
    if (!cache2) return;
    const existing = await cache2.match(keys.file(id));
    if (!existing) await cache2.put(keys.file(id), blobResponse(blob));
    if (!await cache2.match(keys.metadata(id))) await cache2.put(keys.metadata(id), jsonResponse(meta));
    if (thumbnail && !await cache2.match(keys.thumbnail(id))) {
      await cache2.put(keys.thumbnail(id), blobResponse(thumbnail));
    }
  }
  /** Store a thumbnail on its own (used when the server sends one for a file this device has not downloaded). */
  async putThumbnail(id, thumbnail) {
    const d = this.details.get(id);
    if (d) d.thumbnail = thumbnail;
    if (!this.storable) return;
    const cache2 = await this.cacheP;
    if (cache2 && !await cache2.match(keys.thumbnail(id))) await cache2.put(keys.thumbnail(id), blobResponse(thumbnail));
  }
  /** Remove the three cache entries and the map entry. Missing entries are fine. */
  async delete(id) {
    this.details.delete(id);
    const cache2 = await this.cacheP;
    if (!cache2) return;
    await cache2.delete(keys.file(id));
    await cache2.delete(keys.metadata(id));
    await cache2.delete(keys.thumbnail(id));
  }
  /** Has the complete file (not a partial one) in the cache? */
  async has(id) {
    const cache2 = await this.cacheP;
    return !!cache2 && !!await cache2.match(keys.file(id));
  }
}
function blobResponse(blob) {
  return new Response(blob, {
    headers: {
      "Content-Type": blob.type || "application/octet-stream",
      "Content-Length": String(blob.size)
    }
  });
}
function jsonResponse(value2) {
  const body2 = JSON.stringify(value2);
  return new Response(body2, {
    headers: { "Content-Type": "application/json", "Content-Length": String(new TextEncoder().encode(body2).length) }
  });
}
async function readJson(cache2, key) {
  const res = await cache2.match(key);
  if (!res) return null;
  try {
    return await res.json();
  } catch {
    return null;
  }
}
async function readBlob(cache2, key) {
  const res = await cache2.match(key);
  return res ? res.blob() : null;
}
const project = () => (cfg == null ? void 0 : cfg.project) ?? "voip";
const store$1 = new FileStore();
let cfg = null;
let socket = null;
let socketBase = "";
let channel = null;
const baseUrl = () => {
  const b = cfg == null ? void 0 : cfg.base;
  return (typeof b === "function" ? b() : b ?? "").replace(/\/+$/, "");
};
async function configureFiles(next2) {
  cfg = next2;
  socket == null ? void 0 : socket.close();
  socket = null;
  channel == null ? void 0 : channel.close();
  channel = null;
  await store$1.setStorable(next2.storable, baseUrl());
}
function getChannel() {
  if (!cfg) throw new Error("files not configured");
  const base = baseUrl();
  if (!base) throw new Error("no server URL yet");
  if (!channel || socketBase !== base) {
    channel == null ? void 0 : channel.close();
    socket == null ? void 0 : socket.close();
    socketBase = base;
    socket = lookup(base, {
      path: "/files-io",
      auth: { token: cfg.token(), project: project() },
      transports: ["websocket", "polling"]
    });
    channel = new Channel(socketTransport(socket));
  }
  return channel;
}
function chunkKb() {
  return (cfg == null ? void 0 : cfg.chunkKb) ?? DEFAULT_CHUNK_KB;
}
const Files = {
  /**
   * Hash the file, keep a local copy (when storage is on), and upload it. If the server already
   * has these bytes nothing is sent. If an earlier upload was interrupted, it resumes from the
   * server's offset.
   */
  async upload(file, onProgress, knownId, thumbnail) {
    if (!(cfg == null ? void 0 : cfg.token())) throw new Error("not signed in: file not uploaded");
    const id = knownId ?? await hashBlob(file);
    if (thumbnail && thumbnail.size > 0) getChannel().send({ type: MSG.UPLOAD_THUMBNAIL, id, data: await thumbnail.arrayBuffer() });
    const name = sanitizeName(file.name);
    const mime = file.type || "application/octet-stream";
    await upload(getChannel(), file, { name, mime, originalSize: file.size, lastModified: file.lastModified }, { id, chunkKb: chunkKb(), onProgress });
    return id;
  },
  /** A URL on this app's origin. The service worker answers it from the cache, or fetches on a miss. */
  url(id, opts = {}) {
    const u = new URL(`files/${id}`, document.baseURI);
    u.searchParams.set("project", project());
    if (opts.thumbnail) u.searchParams.set("t", "");
    if (opts.download) u.searchParams.set("download", "");
    if (!store$1.isStorable() && cfg) {
      const token = cfg.token();
      if (token) u.searchParams.set("token", token);
    }
    return u.toString();
  },
  /**
   * Ask the server for a file by content ID and return its bytes. Throws if the server does not have
   * it or cannot be reached. Retry is bounded so the caller can fall back quickly.
   */
  async fetch(id, opts = {}) {
    if (!cfg) throw new Error("files not configured");
    await download(getChannel(), store$1, id, { chunkKb: chunkKb(), onProgress: opts.onProgress, retry: { tries: 2, baseMs: 300 } });
    const d = await store$1.detail(id);
    if (!d.blob) throw new Error("server returned no bytes");
    return d.blob;
  },
  /**
   * Does the server hold the finished file? true / false ('not-found'). Throws when the server cannot
   * be asked (offline, not signed in), so a caller never mistakes "unknown" for "not there".
   */
  async onServer(id) {
    if (!cfg) throw new Error("files not configured");
    try {
      await getChannel().requestRetry({ type: MSG.DOWNLOAD_METADATA, id }, [MSG.DOWNLOAD_METADATA], { tries: 2, baseMs: 300 });
      return true;
    } catch (e) {
      if (e instanceof ProtocolError && e.reason === "not-found") return false;
      throw e;
    }
  },
  /**
   * The server's thumbnail for a file id: the Blob, or null when the server has none. Throws when the
   * server cannot be asked (offline, not signed in). Kept by the caller, not in the file cache.
   */
  async fetchThumbnail(id) {
    if (!cfg) throw new Error("files not configured");
    try {
      const reply = await getChannel().requestRetry({ type: MSG.DOWNLOAD_THUMBNAIL, id }, [MSG.DOWNLOAD_THUMBNAIL], { tries: 2, baseMs: 300 });
      return thumbBlob(await toArrayBuffer(reply.data));
    } catch (e) {
      if (e instanceof ProtocolError && e.reason === "not-found") return null;
      throw e;
    }
  },
  async getMetadata(id) {
    const d = await store$1.detail(id);
    return d.meta;
  },
  /** Removes the local copy (the three cache keys and the in-memory entry). The server copy stays. */
  async delete(id) {
    await store$1.delete(id);
  }
};
const scriptRel = "modulepreload";
const assetsURL = function(dep) {
  return "/family/" + dep;
};
const seen = {};
const __vitePreload = function preload(baseModule, deps, importerUrl) {
  let promise = Promise.resolve();
  if (deps && deps.length > 0) {
    let allSettled2 = function(promises) {
      return Promise.all(
        promises.map(
          (p) => Promise.resolve(p).then(
            (value2) => ({ status: "fulfilled", value: value2 }),
            (reason) => ({ status: "rejected", reason })
          )
        )
      );
    };
    document.getElementsByTagName("link");
    const cspNonceMeta = document.querySelector(
      "meta[property=csp-nonce]"
    );
    const cspNonce = (cspNonceMeta == null ? void 0 : cspNonceMeta.nonce) || (cspNonceMeta == null ? void 0 : cspNonceMeta.getAttribute("nonce"));
    promise = allSettled2(
      deps.map((dep) => {
        dep = assetsURL(dep);
        if (dep in seen) return;
        seen[dep] = true;
        const isCss = dep.endsWith(".css");
        const cssSelector = isCss ? '[rel="stylesheet"]' : "";
        if (document.querySelector(`link[href="${dep}"]${cssSelector}`)) {
          return;
        }
        const link = document.createElement("link");
        link.rel = isCss ? "stylesheet" : scriptRel;
        if (!isCss) {
          link.as = "script";
        }
        link.crossOrigin = "";
        link.href = dep;
        if (cspNonce) {
          link.setAttribute("nonce", cspNonce);
        }
        document.head.appendChild(link);
        if (isCss) {
          return new Promise((res, rej) => {
            link.addEventListener("load", res);
            link.addEventListener(
              "error",
              () => rej(new Error(`Unable to preload CSS for ${dep}`))
            );
          });
        }
      })
    );
  }
  function handlePreloadError(err) {
    const e = new Event("vite:preloadError", {
      cancelable: true
    });
    e.payload = err;
    window.dispatchEvent(e);
    if (!e.defaultPrevented) {
      throw err;
    }
  }
  return promise.then((res) => {
    for (const item of res || []) {
      if (item.status !== "rejected") continue;
      handlePreloadError(item.reason);
    }
    return baseModule().catch(handlePreloadError);
  });
};
const KEY = "fam_display";
const LOCAL_DEFAULTS = {
  theme: "auto",
  text: "normal",
  terms: "default",
  motion: "default",
  compact: false,
  startView: "default",
  startTree: "default",
  startPerson: "default",
  cardPics: true,
  cardContact: true,
  cardAddress: true,
  cardNotes: true,
  cardSerial: true,
  dateFormat: "default"
};
const FAMILY_DEFAULTS = {
  defaultView: "last",
  terms: "english",
  dateFormat: "dmy",
  startTree: "collapsed",
  features: { events: true, stats: true, timeline: true, news: true, suggest: true },
  // older family-wide switches; see features.js
  contacts: { phone: true, email: true, address: true },
  visitors: { tree: true, photos: true }
};
let famDoc = null;
const setFamilyDoc = (doc) => {
  famDoc = doc;
};
function readLocal() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}");
  } catch (e) {
    return {};
  }
}
function writeLocal(obj) {
  try {
    localStorage.setItem(KEY, JSON.stringify(obj));
  } catch (e) {
  }
}
function familySettings(doc = famDoc) {
  const s = doc && doc.settings || {};
  return {
    ...FAMILY_DEFAULTS,
    ...s,
    features: { ...FAMILY_DEFAULTS.features, ...s.features || {} },
    contacts: { ...FAMILY_DEFAULTS.contacts, ...s.contacts || {} },
    visitors: { ...FAMILY_DEFAULTS.visitors, ...s.visitors || {} }
  };
}
let offList = null;
const setOff = (list) => {
  offList = list;
};
const OVERVIEW_TABS = ["upcoming", "events", "stats", "timeline", "news"];
const switched = (name) => offList ? !offList.includes(name) : familySettings().features[name] !== false;
const featureOn = (name) => switched(name) && (name !== "overview" || OVERVIEW_TABS.some(switched));
const VIEW_FEATURES = { diagram: "chart", relations: "connections", columns: "browse", list: "directory", overview: "overview" };
const HIDEABLE = ["chart", "connections", "browse", "directory", "overview", "poster", "image", "movie", "upcoming", "search"];
function effective(key) {
  const local = readLocal();
  const fam = familySettings();
  const v = local[key];
  if (v !== void 0 && v !== "default") return v;
  if (key === "terms") return fam.terms;
  if (key === "dateFormat") return fam.dateFormat;
  if (key === "startView") return fam.defaultView;
  if (key === "startTree") return fam.startTree;
  if (key === "startPerson") return "last";
  if (key === "motion") return "normal";
  return LOCAL_DEFAULTS[key];
}
const MONTHS$2 = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
function formatYMD(p, style = effective("dateFormat")) {
  if (!p) return "";
  const dd = String(p.d).padStart(2, "0"), mm = String(p.m).padStart(2, "0");
  switch (style) {
    case "mdy":
      return `${MONTHS$2[p.m - 1]} ${p.d}, ${p.y}`;
    case "ymd":
      return `${p.y}-${mm}-${dd}`;
    case "num":
      return `${dd}/${mm}/${p.y}`;
    case "long":
      return `${p.d} ${LONG[p.m - 1]} ${p.y}`;
    default:
      return `${p.d} ${MONTHS$2[p.m - 1]} ${p.y}`;
  }
}
function applySettings() {
  const root = document.documentElement;
  const l = readLocal();
  const set = (name, on2) => {
    if (on2) root.dataset[name] = "";
    else delete root.dataset[name];
  };
  if (l.theme === "light" || l.theme === "dark") root.dataset.theme = l.theme;
  else delete root.dataset.theme;
  if (l.text === "large" || l.text === "xlarge") root.dataset.text = l.text;
  else delete root.dataset.text;
  root.dataset.off = HIDEABLE.filter((name) => !featureOn(name)).join(" ");
  set("reduceMotion", effective("motion") === "reduce");
  set("compact", !!l.compact);
  set("hidePics", l.cardPics === false);
  set("hideContact", l.cardContact === false);
  set("hideAddress", l.cardAddress === false);
  set("hideNotes", l.cardNotes === false);
  set("hideSerial", l.cardSerial === false);
}
const MONTHS$1 = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const two = (n) => String(n).padStart(2, "0");
const icon$2 = (name) => h("i", { class: "fas fa-" + name, "aria-hidden": "true" });
let pop = null;
function closePop() {
  if (!pop) return;
  pop.box.remove();
  pop.anchor.setAttribute("aria-expanded", "false");
  pop = null;
}
function place() {
  if (!pop) return;
  if (!pop.anchor.isConnected) return closePop();
  const a = (pop.anchor.closest(".filter-chip, .field-pill") || pop.anchor).getBoundingClientRect();
  const { box: box2 } = pop;
  const view = window.visualViewport;
  const width = (view == null ? void 0 : view.width) || innerWidth, height = (view == null ? void 0 : view.height) || innerHeight;
  box2.style.minWidth = Math.min(a.width, width - 16) + "px";
  const below = height - a.bottom - 12, above = a.top - 12;
  const up = below < Math.min(box2.scrollHeight, 260) && above > below;
  box2.style.maxHeight = Math.max(120, up ? above : below) + "px";
  if (box2.querySelector(".ui-search")) box2.style.height = Math.min(pop.full ?? (pop.full = box2.scrollHeight + 2), 340, Math.max(120, up ? above : below)) + "px";
  box2.style.left = Math.max(8, Math.min(a.left, width - box2.offsetWidth - 8)) + "px";
  box2.style.top = (up ? Math.max(8, a.top - box2.offsetHeight - 4) : a.bottom + 4) + "px";
}
function openPop(anchor, cls, ...kids) {
  closePop();
  const box2 = h("div", { class: "ui-pop " + cls }, ...kids);
  for (const type of ["click", "pointerdown"]) box2.addEventListener(type, (e) => e.stopPropagation());
  document.body.append(box2);
  anchor.setAttribute("aria-expanded", "true");
  pop = { box: box2, anchor };
  place();
  return box2;
}
document.addEventListener("pointerdown", (e) => {
  if (pop && !pop.box.contains(e.target) && !pop.anchor.contains(e.target)) closePop();
}, true);
document.addEventListener("keydown", (e) => {
  if (!pop) return;
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    const a = pop.anchor;
    closePop();
    a.focus();
  } else if (e.key === "Tab") closePop();
  else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && pop.box.contains(document.activeElement)) {
    e.preventDefault();
    const items = [...pop.box.querySelectorAll("button:not([hidden])")];
    if (!items.length) return;
    const i = items.indexOf(document.activeElement) + (e.key === "ArrowDown" ? 1 : -1);
    items[(i + items.length) % items.length].focus();
  }
}, true);
document.addEventListener("scroll", (e) => {
  if (pop && !pop.box.contains(e.target)) place();
}, true);
window.addEventListener("resize", place);
(_a = window.visualViewport) == null ? void 0 : _a.addEventListener("resize", place);
const synced = /* @__PURE__ */ new WeakMap();
function watchValue(el, proto, props, draw2) {
  for (const prop of props) {
    const own = Object.getOwnPropertyDescriptor(proto, prop);
    Object.defineProperty(el, prop, { configurable: true, get() {
      return own.get.call(el);
    }, set(v) {
      own.set.call(el, v);
      draw2();
    } });
  }
}
const emit = (el) => {
  for (const type of ["input", "change"]) el.dispatchEvent(new Event(type, { bubbles: true }));
};
function standIn(el, cls, draw2, open) {
  const text2 = h("span", { class: "ui-text" });
  const button = h(
    "button",
    { type: "button", class: `ui-field ${cls} ${el.className}`.trim(), "aria-haspopup": "true", "aria-expanded": "false", "aria-label": el.getAttribute("aria-label") },
    text2,
    icon$2(cls === "ui-date" ? "calendar-day" : cls === "ui-time" ? "clock" : "chevron-down")
  );
  el.before(button);
  el.classList.add("ui-native");
  el.tabIndex = -1;
  el.setAttribute("aria-hidden", "true");
  el.focus = () => button.focus();
  const redraw2 = () => {
    draw2(text2);
    button.hidden = el.hidden;
    button.disabled = el.disabled;
  };
  button.addEventListener("click", (e) => {
    e.preventDefault();
    if ((pop == null ? void 0 : pop.anchor) === button) closePop();
    else open(button);
  });
  el.addEventListener("change", redraw2);
  synced.set(el, redraw2);
  new MutationObserver(redraw2).observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled", "hidden", "value"] });
  redraw2();
}
const SEARCH_FROM = 8;
function searchBox(items) {
  const input = h("input", { type: "text", class: "ui-search", placeholder: "Search", "aria-label": "Search", autocomplete: "off", spellcheck: "false" });
  input.addEventListener("input", () => {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    for (const item of items) item.hidden = !words.every((w) => item.textContent.toLowerCase().includes(w));
  });
  input.addEventListener("keydown", (e) => {
    var _a2;
    if (e.key === "Enter") {
      e.preventDefault();
      (_a2 = items.find((i) => !i.hidden && !i.disabled)) == null ? void 0 : _a2.click();
    }
  });
  return input;
}
function upgradeSelect(el) {
  const draw2 = (text2) => {
    var _a2;
    text2.textContent = ((_a2 = el.options[el.selectedIndex]) == null ? void 0 : _a2.text) ?? "";
  };
  standIn(el, "ui-select", draw2, (anchor) => {
    var _a2;
    const items = [...el.options].map((o, i) => h("button", {
      type: "button",
      class: "ui-option" + (i === el.selectedIndex ? " current" : ""),
      role: "option",
      "aria-selected": String(i === el.selectedIndex),
      disabled: o.disabled,
      onclick: () => {
        const changed = i !== el.selectedIndex;
        closePop();
        anchor.focus();
        if (changed) {
          el.selectedIndex = i;
          emit(el);
        }
      }
    }, o.text));
    const search = items.length > SEARCH_FROM ? searchBox(items) : null;
    const box2 = openPop(anchor, "ui-list", ...search ? [search] : [], ...items);
    box2.setAttribute("role", "listbox");
    const current = box2.querySelector(".current") || items[0];
    current == null ? void 0 : current.scrollIntoView({ block: "nearest" });
    (_a2 = search && matchMedia("(pointer: fine)").matches ? search : current) == null ? void 0 : _a2.focus({ preventScroll: true });
  });
  watchValue(el, HTMLSelectElement.prototype, ["value", "selectedIndex"], () => synced.get(el)());
}
const readDate = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || "");
  return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
};
function calendar(el, anchor) {
  const now = /* @__PURE__ */ new Date();
  const picked = readDate(el.value);
  let y = (picked == null ? void 0 : picked.y) ?? now.getFullYear(), m = ((picked == null ? void 0 : picked.m) ?? now.getMonth() + 1) - 1, mode = "days";
  const set = (value2) => {
    el.value = value2;
    closePop();
    anchor.focus();
    emit(el);
  };
  const box2 = openPop(anchor, "ui-cal");
  const cell = (label, on2, onclick, extra = "") => h("button", { type: "button", class: "ui-cell" + (on2 ? " current" : "") + extra, onclick }, label);
  const draw2 = () => {
    const step = (by) => () => {
      if (mode === "years") y += by * 20;
      else if (mode === "months") y += by;
      else {
        const next2 = new Date(y, m + by, 1);
        y = next2.getFullYear();
        m = next2.getMonth();
      }
      draw2();
    };
    const head2 = h(
      "div",
      { class: "ui-cal-head" },
      h("button", { type: "button", class: "ui-cell", "aria-label": "Previous", onclick: step(-1) }, icon$2("chevron-left")),
      h("button", { type: "button", class: "ui-cell ui-title", "data-tip": "Pick month", onclick: () => {
        mode = "months";
        draw2();
      } }, MONTHS$1[m]),
      h("button", { type: "button", class: "ui-cell ui-title", "data-tip": "Pick year", onclick: () => {
        mode = "years";
        draw2();
      } }, String(y)),
      h("button", { type: "button", class: "ui-cell", "aria-label": "Next", onclick: step(1) }, icon$2("chevron-right"))
    );
    let grid;
    if (mode === "years") {
      const from = y - y % 20;
      grid = h("div", { class: "ui-grid cols-4" }, Array.from({ length: 20 }, (_, i) => cell(String(from + i), from + i === y, () => {
        y = from + i;
        mode = "months";
        draw2();
      })));
    } else if (mode === "months")
      grid = h("div", { class: "ui-grid cols-4" }, MONTHS$1.map((name, i) => cell(name, i === m, () => {
        m = i;
        mode = "days";
        draw2();
      })));
    else {
      const lead = new Date(y, m, 1).getDay(), count = new Date(y, m + 1, 0).getDate();
      grid = h(
        "div",
        { class: "ui-grid cols-7" },
        ["S", "M", "T", "W", "T", "F", "S"].map((d) => h("span", { class: "ui-dow" }, d)),
        Array.from({ length: lead }, () => h("span")),
        Array.from({ length: count }, (_, i) => {
          const d = i + 1;
          const today = y === now.getFullYear() && m === now.getMonth() && d === now.getDate();
          return cell(String(d), picked && picked.y === y && picked.m === m + 1 && picked.d === d, () => set(`${y}-${two(m + 1)}-${two(d)}`), today ? " today" : "");
        })
      );
    }
    box2.replaceChildren(head2, grid, h(
      "div",
      { class: "ui-cal-foot" },
      h("button", { type: "button", class: "ui-cell", onclick: () => set("") }, "Clear"),
      h("button", { type: "button", class: "ui-cell", onclick: () => set(`${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`) }, "Today")
    ));
    place();
  };
  draw2();
}
function clock(el, anchor) {
  let [hh, mm] = el.value ? el.value.split(":") : [null, null];
  const set = (value2) => {
    el.value = value2;
    emit(el);
  };
  const column = (values, current, onPick) => h("div", { class: "ui-wheel" }, values.map((v) => h("button", {
    type: "button",
    class: "ui-option" + (v === current ? " current" : ""),
    onclick: (e) => {
      for (const b of e.currentTarget.parentNode.children) b.classList.toggle("current", b === e.currentTarget);
      onPick(v);
      set(`${hh}:${mm}`);
    }
  }, v)));
  const minutes = [.../* @__PURE__ */ new Set([...Array.from({ length: 12 }, (_, i) => two(i * 5)), ...mm ? [mm] : []])].sort();
  const box2 = openPop(
    anchor,
    "ui-clock",
    h(
      "div",
      { class: "ui-wheels" },
      column(Array.from({ length: 24 }, (_, i) => two(i)), hh, (v) => {
        hh = v;
        mm ?? (mm = "00");
      }),
      column(minutes, mm, (v) => {
        mm = v;
        hh ?? (hh = "00");
      })
    ),
    h(
      "div",
      { class: "ui-cal-foot" },
      h("button", { type: "button", class: "ui-cell", onclick: () => {
        set("");
        closePop();
        anchor.focus();
      } }, "Clear"),
      h("button", { type: "button", class: "ui-cell", onclick: () => {
        closePop();
        anchor.focus();
      } }, "Done")
    )
  );
  for (const current of box2.querySelectorAll(".current")) current.scrollIntoView({ block: "nearest" });
}
function upgradeWhen(el) {
  const date = el.type === "date";
  const draw2 = (text2) => {
    const parsed = date && readDate(el.value);
    text2.textContent = parsed ? formatYMD(parsed) : el.value || (date ? "Pick date" : "Pick time");
    text2.classList.toggle("empty", !el.value);
  };
  if (el.required) {
    el.required = false;
    el.dataset.required = "";
  }
  standIn(el, date ? "ui-date" : "ui-time", draw2, (anchor) => (date ? calendar : clock)(el, anchor));
  watchValue(el, HTMLInputElement.prototype, ["value"], () => synced.get(el)());
}
document.addEventListener("submit", (e) => {
  const missing = e.target.querySelector("input[data-required]");
  if (!missing || missing.value) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  missing.previousElementSibling.click();
}, true);
document.addEventListener("reset", (e) => setTimeout(() => {
  var _a2;
  for (const el of e.target.querySelectorAll(".ui-native")) (_a2 = synced.get(el)) == null ? void 0 : _a2();
}), true);
function upgradeSuggest(input) {
  const listId = input.getAttribute("list");
  input.removeAttribute("list");
  input.setAttribute("autocomplete", "off");
  let picking = false;
  const show2 = () => {
    var _a2;
    const typed = input.value.trim().toLowerCase();
    const all2 = [...((_a2 = document.getElementById(listId)) == null ? void 0 : _a2.options) || []].map((o) => o.value);
    const found = (all2.some((v) => v.toLowerCase() === typed) ? all2 : all2.filter((v) => v.toLowerCase().includes(typed))).slice(0, 50);
    if (!found.length) {
      if ((pop == null ? void 0 : pop.anchor) === input) closePop();
      return;
    }
    const box2 = openPop(input, "ui-list", ...found.map((value2) => h("button", {
      type: "button",
      class: "ui-option",
      tabindex: "-1",
      onclick: () => {
        picking = true;
        input.value = value2;
        closePop();
        emit(input);
        picking = false;
      }
    }, value2)));
    box2.addEventListener("mousedown", (e) => e.preventDefault());
  };
  input.addEventListener("focus", show2);
  input.addEventListener("click", () => {
    if ((pop == null ? void 0 : pop.anchor) !== input) show2();
  });
  input.addEventListener("input", () => {
    if (!picking) show2();
  });
  input.addEventListener("blur", () => {
    if ((pop == null ? void 0 : pop.anchor) === input) closePop();
  });
  input.addEventListener("keydown", (e) => {
    if ((pop == null ? void 0 : pop.anchor) !== input) return;
    const items = [...pop.box.querySelectorAll("button")];
    let i = items.findIndex((b) => b.classList.contains("current"));
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      i = (i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      items.forEach((b, n) => b.classList.toggle("current", n === i));
      items[i].scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" && i >= 0) {
      e.preventDefault();
      e.stopPropagation();
      items[i].click();
    }
  });
}
const KINDS = 'select, input[type="date"], input[type="time"], input[list]';
const done = /* @__PURE__ */ new WeakSet();
function upgrade(root) {
  if (root.nodeType !== 1) return;
  for (const el of [root, ...root.querySelectorAll(KINDS)]) {
    if (!el.matches(KINDS) || done.has(el) || !el.parentNode) continue;
    done.add(el);
    if (el.tagName === "SELECT") upgradeSelect(el);
    else if (el.hasAttribute("list")) upgradeSuggest(el);
    else upgradeWhen(el);
  }
}
upgrade(document.body);
new MutationObserver((records) => {
  for (const r of records) for (const node of r.addedNodes) upgrade(node);
  if (pop && !pop.anchor.isConnected) closePop();
}).observe(document.body, { childList: true, subtree: true });
function ask(title, yes = "Yes") {
  return new Promise((resolve) => {
    let o;
    const onKey2 = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        o.close();
      }
    };
    const no = h("button", { type: "button", class: "btn btn-outline", onclick: () => o.close() }, "Cancel");
    const go2 = h("button", { type: "button", class: "btn " + (/^(Delete|Remove|Discard)$/.test(yes) ? "btn-danger" : "btn-primary"), onclick: () => {
      resolve(true);
      o.close();
    } }, yes);
    o = overlay(title, h("div", { class: "ui-ask" }, no, go2), { onClose: () => {
      document.removeEventListener("keydown", onKey2, true);
      resolve(false);
    } });
    o.box.classList.add("ui-ask-overlay");
    document.addEventListener("keydown", onKey2, true);
    no.focus();
  });
}
function keeper(form, extra = () => "") {
  const read2 = () => JSON.stringify([[...form.querySelectorAll("input, textarea, select")].map((e) => /checkbox|radio/.test(e.type) ? e.checked : e.value), extra()]);
  const start = read2();
  return async () => read2() === start || ask("Discard changes?", "Discard");
}
let shownNote = null;
function endNote(undone) {
  var _a2, _b2;
  const n = shownNote;
  if (!n) return;
  shownNote = null;
  clearTimeout(n.timer);
  n.el.remove();
  if (undone) (_a2 = n.undo) == null ? void 0 : _a2.call(n);
  else (_b2 = n.done) == null ? void 0 : _b2.call(n);
}
function note(text2, { undo, done: done2 } = {}) {
  endNote(false);
  const el = h(
    "div",
    { class: "ui-note", role: "status" },
    text2,
    undo ? h("button", { type: "button", class: "ui-undo", onclick: () => endNote(true) }, "Undo") : null
  );
  document.body.append(el);
  shownNote = { el, undo, done: done2, timer: setTimeout(() => endNote(false), undo ? 6e3 : 3500) };
}
const holding = () => !!(shownNote == null ? void 0 : shownNote.done);
function commit() {
  if (holding()) endNote(false);
}
const CARD_W = 132, CARD_H = 186;
const GAP_X = 18, GAP_Y = 62;
const SVG = "http://www.w3.org/2000/svg";
const LINE_COLOURS = ["#e3bd82", "#8fc4a8", "#9db8e0", "#e39db2", "#c9b0e8"];
const BIG = 150;
const LOOKS = [["tree", "sitemap", "Tree grows"], ["screens", "table-cells", "Screens"], ["line", "arrow-down-long", "My line"], ["all", "play", "Play all"]];
const icon$1 = (name) => h("i", { class: "fas fa-" + name, "aria-hidden": "true" });
const cut = (text2, n) => {
  const t = String(text2 || "").trim().split("\n")[0];
  return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t;
};
const yearOf = (s) => {
  var _a2;
  return (_a2 = /^\d{4}/.exec(s || "")) == null ? void 0 : _a2[0];
};
let X$1 = null, box$1 = null, stage, head, bar, playBtn, soundBtn;
let scenes = [], at = 0, playing = false, timer$1 = 0, left = 0, since = 0;
function years(p) {
  const born = yearOf(p.dob), died = yearOf(p.dod);
  return born && died ? `${born} – ${died}` : born ? `Born ${born}` : died ? `Died ${died}` : "";
}
function face(p) {
  const pic = p.image && readLocal().cardPics !== false;
  return h("div", { class: "mv-face" }, pic ? h("img", { alt: "", "data-picture": p.image }) : null, h("i", { class: "fas fa-user", hidden: !!pic }));
}
function card$1(p, extra = "") {
  const show2 = readLocal();
  const story = show2.cardNotes === false ? "" : cut(p.story || p.notes, 90);
  const when2 = years(p);
  return h(
    "div",
    { class: `mv-card ${String(p.gender || "").toLowerCase()} ${extra}`.trim() },
    face(p),
    h("strong", {}, p.name || "Unnamed"),
    when2 ? h("span", { class: "mv-years" }, when2) : null,
    story ? h("small", {}, story) : null
  );
}
function parentsOf(kid) {
  const couple2 = kid.parent.couple;
  const other = kid.from ? couple2[kid.from] : couple2.find((p) => p.serial != null && p.serial === kid.person.coParent);
  return other ? [couple2[0], other] : [couple2[0]];
}
const chip = (p) => h("span", { class: `mv-parent ${String(p.gender || "").toLowerCase()}` }, face(p), h("b", {}, p.name || "Unnamed"));
const storyTime = (people) => people.some((p) => p.story || p.notes) ? 1400 : 0;
function layout(root, cols, rows) {
  const size = (person) => {
    const couple2 = [person, ...person.spouses || []];
    const own = couple2.length * CARD_W + (couple2.length - 1) * 8;
    const kids = couple2.flatMap((p, mother) => (p.children || []).map((c) => ({ ...size(c), from: mother })));
    const node = { person, couple: couple2, own, kids, blocks: [] };
    let leaves = null;
    for (const kid of node.kids) {
      if (kid.kids.length) {
        node.blocks.push({ items: [kid], w: kid.w, h: kid.h });
        leaves = null;
        continue;
      }
      if ((leaves == null ? void 0 : leaves.from) !== kid.from) node.blocks.push(leaves = { items: [], grid: true, from: kid.from });
      leaves.items.push(kid);
    }
    for (const block of node.blocks.filter((x) => x.grid)) {
      const per = Math.max(1, Math.min(cols, Math.ceil(Math.sqrt(block.items.length * 2))));
      const lines = Array.from({ length: Math.ceil(block.items.length / per) }, (_, i) => block.items.slice(i * per, (i + 1) * per));
      block.pages = Array.from({ length: Math.ceil(lines.length / rows) }, (_, i) => lines.slice(i * rows, (i + 1) * rows));
      const width = (r) => r.reduce((sum, k) => sum + k.own + GAP_X, -GAP_X);
      block.w = Math.max(...lines.map(width));
      block.h = Math.min(lines.length, rows) * (CARD_H + GAP_Y) - GAP_Y;
    }
    node.kidsW = node.blocks.reduce((sum, x) => sum + x.w + GAP_X, -GAP_X);
    node.w = Math.max(own, node.kidsW);
    node.h = CARD_H + (node.blocks.length ? GAP_Y + Math.max(...node.blocks.map((x) => x.h)) : 0);
    return node;
  };
  const top = size(root);
  const place2 = (node, x, y) => {
    node.x = x + (node.w - node.own) / 2;
    node.y = y;
    let bx = x + (node.w - node.kidsW) / 2;
    const ky = y + CARD_H + GAP_Y;
    for (const block of node.blocks) {
      if (!block.grid) place2(block.items[0], bx, ky);
      else block.pages.forEach((page, p) => page.forEach((row, i) => {
        let rx = bx + (block.w - row.reduce((sum, k) => sum + k.own + GAP_X, -GAP_X)) / 2;
        for (const kid of row) {
          place2(kid, rx, ky + i * (CARD_H + GAP_Y));
          kid.turn = { block, page: p };
          rx += kid.own + GAP_X;
        }
      }));
      bx += block.w + GAP_X;
    }
    for (const kid of node.kids) kid.parent = node;
  };
  place2(top, 0, 0);
  return top;
}
function linkTo(kid) {
  if (!kid.parent) return null;
  const page = kid.turn && kid.turn.block.pages[kid.turn.page];
  const stacked = page && page.length > 1;
  if (stacked && page[0][0] !== kid) return null;
  const couple2 = kid.parent.couple.length;
  const fromX = kid.parent.x + kid.from * (CARD_W + 8) + CARD_W / 2;
  const bus = kid.parent.y + CARD_H + (couple2 > 2 ? 12 + kid.from * Math.min(12, 40 / (couple2 - 1)) : GAP_Y / 2);
  let toX = kid.x + CARD_W / 2, toY = kid.y, box2 = null;
  if (stacked) {
    const f = frame(page.flat());
    box2 = { x: f.l - 7, y: f.t - 7, width: f.r - f.l + 14, height: f.b - f.t + 14 };
    toX = (f.l + f.r) / 2;
    toY = box2.y;
  }
  return { mother: couple2 > 2 ? kid.from : null, box: box2, path: `M${fromX} ${kid.parent.y + CARD_H} V${bus} H${toX} V${toY}` };
}
const frame = (nodes) => ({
  l: Math.min(...nodes.map((u) => u.x)),
  r: Math.max(...nodes.map((u) => u.x + u.own)),
  t: Math.min(...nodes.map((u) => u.y)),
  b: Math.max(...nodes.map((u) => u.y + CARD_H))
});
const withParents = (kids) => [.../* @__PURE__ */ new Set([...kids, ...kids.map((k) => k.parent).filter(Boolean)])];
const scaleFor = (f, W, H) => Math.min((W - 24) / (f.r - f.l), (H - 24) / (f.b - f.t), 1.35);
function treeScenes(root) {
  box$1.classList.add("mv-tree");
  const W = stage.clientWidth, H = stage.clientHeight;
  const least = Math.min(W > 900 ? 0.8 : X$1.members().length > BIG ? 0.5 : 0.6, (H - 24) / (2 * CARD_H + GAP_Y));
  const cols = Math.max(2, Math.floor(W / 0.7 / (CARD_W + GAP_X)));
  const shownAt = Math.max(least, Math.min(1.35, (W - 24) / (cols * (CARD_W + GAP_X) - GAP_X)));
  const top = layout(root, cols, Math.max(1, Math.floor(((H - 24) / Math.min(shownAt, Math.max(least, 0.7)) - CARD_H) / (CARD_H + GAP_Y))));
  const room = Math.min(least, Math.max(0.48, (W - 24) / top.own));
  const fits = (kids) => scaleFor(frame(kids), W, H) >= room;
  const samePage = (a, b) => {
    var _a2, _b2, _c, _d, _e, _f;
    return !a.turn && !b.turn || ((_a2 = a.turn) == null ? void 0 : _a2.block) === ((_b2 = b.turn) == null ? void 0 : _b2.block) && ((_c = a.turn) == null ? void 0 : _c.page) === ((_d = b.turn) == null ? void 0 : _d.page) || ((_e = a.turn) == null ? void 0 : _e.block) !== ((_f = b.turn) == null ? void 0 : _f.block);
  };
  const steps = [{ kids: [top], gen: 1 }];
  for (let gen = 2, level = [top]; level.length; gen++) {
    let open = null;
    for (const node of level) for (const kid of node.kids) {
      if (open && open.kids.every((k) => samePage(k, kid)) && new Set([...open.kids, kid].map((k) => parentsOf(k).map((p) => p.serial).join())).size <= 2 && fits(withParents([...open.kids, kid]))) open.kids.push(kid);
      else steps.push(open = { kids: [kid], gen });
    }
    level = level.flatMap((n) => n.kids);
  }
  const lines = document.createElementNS(SVG, "svg");
  lines.setAttribute("class", "mv-lines");
  const world = h("div", { class: "mv-world" }, lines);
  const shown2 = [];
  steps.forEach((step, i) => {
    for (const kid of step.kids) {
      const unit = h("div", { class: "mv-unit", style: `left:${kid.x}px;top:${kid.y}px` }, kid.couple.map((p, n) => card$1(p, n ? "spouse" : "")));
      world.append(unit);
      shown2.push([unit, i, kid]);
      const link = linkTo(kid);
      if (!link) continue;
      const draw2 = (tag, attrs) => {
        const el = document.createElementNS(SVG, tag);
        for (const [key, value2] of Object.entries(attrs)) el.setAttribute(key, value2);
        if (link.mother != null) el.style.stroke = LINE_COLOURS[link.mother % LINE_COLOURS.length];
        lines.append(el);
        shown2.push([el, i, kid]);
      };
      if (link.box) draw2("rect", { ...link.box, rx: 24, pathLength: 1 });
      draw2("path", { d: link.path, pathLength: 1 });
    }
  });
  const pace = Math.max(1500, Math.min(3e3, 18e4 / steps.length));
  return steps.map((step, i) => {
    return {
      title: `Generation ${step.gen}`,
      parents: [...new Set(step.kids.filter((k) => k.parent).flatMap(parentsOf))],
      // a shared father shows once
      ms: pace + (steps.length > 80 ? 0 : storyTime(step.kids.flatMap((k) => k.couple))),
      draw() {
        if (world.parentNode !== stage) stage.replaceChildren(world);
        world.getBoundingClientRect();
        const turns = /* @__PURE__ */ new Map();
        steps.slice(0, i + 1).forEach((s2) => s2.kids.forEach((k) => {
          if (k.turn) turns.set(k.turn.block, k.turn.page);
        }));
        for (const [el, when2, kid] of shown2) el.classList.toggle("on", when2 <= i && (!kid.turn || turns.get(kid.turn.block) === kid.turn.page));
        const W2 = stage.clientWidth, H2 = stage.clientHeight;
        let f = frame(withParents(step.kids));
        if (scaleFor(f, W2, H2) < room * 0.85) f = frame(step.kids);
        const s = Math.max(room * 0.85, scaleFor(f, W2, H2));
        world.style.transform = `translate(${W2 / 2 - (f.l + f.r) / 2 * s}px, ${H2 / 2 - (f.t + f.b) / 2 * s}px) scale(${s})`;
      }
    };
  });
}
function screenScenes(members) {
  const zoom2 = members.length > BIG ? 0.75 : 1;
  const cols = Math.max(2, Math.floor((stage.clientWidth - 16) / zoom2 / (CARD_W + 10)));
  const rows = Math.max(1, Math.floor((stage.clientHeight - 16) / zoom2 / (CARD_H + 10)));
  const fit = cols * rows;
  const byGen = /* @__PURE__ */ new Map();
  for (const m of members) (byGen.get(m.generation) || byGen.set(m.generation, []).get(m.generation)).push(X$1.person(m.path));
  const pages = [...byGen].sort((a, b) => a[0] - b[0]).flatMap(([gen, people]) => Array.from({ length: Math.ceil(people.length / fit) }, (_, i) => ({ gen, total: people.length, people: people.slice(i * fit, (i + 1) * fit) })));
  const pace = Math.max(2500, Math.min(4e3, 18e4 / pages.length));
  return pages.map((page) => ({
    title: `Generation ${page.gen}`,
    sub: `${page.total} ${page.total === 1 ? "person" : "people"}`,
    ms: pace + storyTime(page.people),
    draw() {
      stage.replaceChildren(h("div", { class: "mv-grid", style: `zoom:${zoom2}` }, page.people.map((p, i) => {
        const c = card$1(p, "in");
        c.style.animationDelay = Math.min(i * 90, 900) + "ms";
        return c;
      })));
    }
  }));
}
function lineScenes(path) {
  const parts2 = path.split(".");
  const chain = parts2.map((_, i) => parts2.slice(0, i + 1).join(".")).map((p) => X$1.person(p)).filter(Boolean);
  return chain.map((p, i) => ({
    title: i === chain.length - 1 ? p.name || "Unnamed" : "My line",
    sub: `${i + 1} of ${chain.length}`,
    ms: 3e3 + storyTime([p]),
    draw() {
      stage.replaceChildren(h("div", { class: "mv-one" }, card$1(p, "big in")));
    }
  }));
}
const SOUND_KEY = "fam_movie_sound";
const CHORDS = [[220, 261.6, 329.6], [174.6, 220, 261.6], [261.6, 329.6, 392], [196, 246.9, 293.7]];
const soundOn = () => {
  try {
    return localStorage.getItem(SOUND_KEY) !== "off";
  } catch (e) {
    return true;
  }
};
let audio = null, master = null, loop = 0, nextAt = 0, chord = 0;
function tone(freq, start, length, volume, type) {
  const osc = audio.createOscillator(), gain = audio.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + length * 0.3);
  gain.gain.linearRampToValueAtTime(0, start + length);
  osc.connect(gain).connect(master);
  osc.start(start);
  osc.stop(start + length);
}
function schedule() {
  while (nextAt < audio.currentTime + 1.5) {
    const notes = CHORDS[chord++ % CHORDS.length];
    for (const f of notes) tone(f, nextAt, 5, 0.05, "sine");
    tone(notes[0] / 2, nextAt, 5, 0.06, "triangle");
    notes.forEach((f, i) => tone(f * 2, nextAt + 0.4 + i, 1.8, 0.025, "sine"));
    nextAt += 4;
  }
}
function startMusic() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  if (!audio) {
    audio = new Ctx();
    master = audio.createGain();
    const soft = audio.createBiquadFilter();
    soft.type = "lowpass";
    soft.frequency.value = 1400;
    master.connect(soft).connect(audio.destination);
    master.gain.value = soundOn() ? 1 : 0;
    nextAt = 0.1;
    chord = 0;
    loop = setInterval(schedule, 400);
  }
  audio.resume().catch(() => {
  });
}
function stopMusic() {
  clearInterval(loop);
  audio == null ? void 0 : audio.close();
  audio = master = null;
}
function showSound() {
  const on2 = soundOn();
  soundBtn.replaceChildren(icon$1(on2 ? "volume-high" : "volume-xmark"));
  soundBtn.title = on2 ? "Sound off" : "Sound on";
  soundBtn.setAttribute("aria-label", soundBtn.title);
  if (master) master.gain.value = on2 ? 1 : 0;
}
function setPlaying(on2) {
  clearTimeout(timer$1);
  if (playing) left = Math.max(400, left - (Date.now() - since));
  playing = on2;
  if (on2) {
    since = Date.now();
    timer$1 = setTimeout(next, left);
    audio == null ? void 0 : audio.resume().catch(() => {
    });
  } else audio == null ? void 0 : audio.suspend().catch(() => {
  });
  playBtn.replaceChildren(icon$1(on2 ? "pause" : "play"));
  playBtn.title = on2 ? "Pause" : "Play";
  playBtn.setAttribute("aria-label", playBtn.title);
}
function show$1(i) {
  var _a2;
  if (!scenes.length) return;
  at = Math.max(0, Math.min(i, scenes.length - 1));
  const scene = scenes[at];
  head.replaceChildren(
    h("h2", {}, scene.title),
    ...scene.sub ? [h("p", {}, scene.sub)] : [],
    ...((_a2 = scene.parents) == null ? void 0 : _a2.length) ? [h("div", { class: "mv-parents" }, scene.parents.map(chip))] : []
  );
  scene.draw();
  hydratePictures(box$1);
  bar.style.width = (at + 1) / scenes.length * 100 + "%";
  left = scene.ms;
  if (playing) {
    clearTimeout(timer$1);
    since = Date.now();
    timer$1 = setTimeout(next, left);
  }
}
function next() {
  if (at < scenes.length - 1) return show$1(at + 1);
  setPlaying(false);
  left = 0;
}
function toggle() {
  if (!scenes.length) return;
  if (!playing && at === scenes.length - 1 && left <= 400) {
    playing = false;
    show$1(0);
  }
  setPlaying(!playing);
}
function play(look, linePath) {
  box$1.classList.remove("choosing");
  const data2 = X$1.doc();
  const make = {
    tree: () => treeScenes(data2.rootPerson),
    screens: () => screenScenes(X$1.members()),
    line: () => linePath ? lineScenes(linePath) : []
  };
  scenes = look === "all" ? [...make.tree(), ...make.screens(), ...make.line()] : make[look]();
  startMusic();
  playing = false;
  at = 0;
  show$1(0);
  setPlaying(true);
  playBtn.focus();
}
function choose(look) {
  var _a2;
  const me = (_a2 = X$1.me()) == null ? void 0 : _a2.path;
  if (look !== "line" && look !== "all") return play(look);
  if (me) return play(look, me);
  const select = h("select", { class: "auth-input", "aria-label": "Person" }, X$1.members().map((m) => h("option", { value: m.path }, `${m.name || "Unnamed"} #${m.serial ?? ""}`)));
  stage.replaceChildren(h(
    "div",
    { class: "mv-menu" },
    h("h3", {}, "Whose line?"),
    select,
    h("button", { type: "button", class: "auth-btn", onclick: () => play(look, select.value) }, "Play")
  ));
}
function menu() {
  setPlaying(false);
  stopMusic();
  scenes = [];
  box$1.classList.remove("mv-tree");
  box$1.classList.add("choosing");
  head.replaceChildren(h("h2", {}, X$1.doc().familyName || "Family"));
  stage.replaceChildren(h("div", { class: "mv-menu" }, LOOKS.map(([key, ic, label]) => h("button", { type: "button", class: "mv-look", "data-look": key, onclick: () => choose(key) }, icon$1(ic), h("span", {}, label)))));
  stage.querySelector("button").focus();
}
function onKey$1(e) {
  var _a2, _b2;
  if (document.querySelector(".ui-pop")) return;
  const act = { Escape: closeMovie, " ": toggle, ArrowRight: () => scenes.length && show$1(at + 1), ArrowLeft: () => scenes.length && show$1(at - 1) }[e.key];
  if (!act || e.key === " " && ((_b2 = (_a2 = e.target).closest) == null ? void 0 : _b2.call(_a2, "button"))) return;
  e.preventDefault();
  e.stopPropagation();
  act();
}
const onHide = () => {
  if (document.hidden && playing) setPlaying(false);
};
const onResize = () => {
  if (scenes.length) scenes[at].draw();
  hydratePictures(stage);
};
function closeMovie() {
  if (!box$1) return;
  setPlaying(false);
  stopMusic();
  document.removeEventListener("keydown", onKey$1, true);
  document.removeEventListener("visibilitychange", onHide);
  window.removeEventListener("resize", onResize);
  box$1.remove();
  box$1 = null;
  document.body.classList.remove("mv-open");
}
function openMovie(hooks) {
  var _a2;
  X$1 = hooks;
  if (box$1 || !((_a2 = X$1.doc()) == null ? void 0 : _a2.rootPerson)) return;
  const button = (ic, tip2, onclick) => h("button", { type: "button", class: "mv-btn", title: tip2, "aria-label": tip2, onclick }, icon$1(ic));
  head = h("div", { class: "mv-head" });
  stage = h("div", { class: "mv-stage", onclick: (e) => {
    if (scenes.length && !e.target.closest("button")) toggle();
  } });
  bar = h("i");
  playBtn = button("play", "Play", toggle);
  soundBtn = button("volume-high", "Sound off", () => {
    try {
      localStorage.setItem(SOUND_KEY, soundOn() ? "off" : "on");
    } catch (e) {
    }
    showSound();
  });
  box$1 = h(
    "div",
    { class: "movie", role: "dialog", "aria-modal": "true", "aria-label": "Family movie" },
    head,
    button("xmark", "Close", closeMovie),
    stage,
    h(
      "div",
      { class: "mv-controls" },
      button("table-cells-large", "Change look", menu),
      button("backward-step", "Back", () => show$1(at - 1)),
      playBtn,
      button("forward-step", "Next", () => show$1(at + 1)),
      soundBtn,
      h("div", { class: "mv-bar" }, bar)
    )
  );
  box$1.children[1].classList.add("mv-close");
  document.body.append(box$1);
  document.body.classList.add("mv-open");
  document.addEventListener("keydown", onKey$1, true);
  document.addEventListener("visibilitychange", onHide);
  window.addEventListener("resize", onResize);
  playing = false;
  showSound();
  menu();
}
const PAPER = "#f4efe2", INK = "#1d2b25", GREEN = "#1f5c47", SOFT = "#6b776f";
const BRANCHES = ["#1f6f52", "#b4772f", "#3f6fa8", "#a84a6a", "#6d55a8", "#6f7a2a"];
const TINT = { male: "#4a7aa8", female: "#c06a86" };
const MARGIN = 40, HEAD = 150, COL = 250, ROW = 20;
const MAX_PIXELS = 16e6, MAX_SIDE = 16e3;
const body = (size, weight = 500) => `${weight} ${size}px Inter, sans-serif`;
const display = (size) => `600 ${size}px Fraunces, Georgia, serif`;
let box = null, sheet = null, zoom = 1, onKey = null;
function text(g, value2, x, y, { font = body(12), colour = INK, align = "left", max } = {}) {
  g.font = font;
  g.fillStyle = colour;
  g.textAlign = align;
  let t = String(value2);
  while (max && t.length > 1 && g.measureText(t).width > max) t = t.slice(0, -2).trimEnd() + "…";
  g.fillText(t, x, y);
}
function nameLines(g, name, width) {
  g.font = body(13, 700);
  const words = String(name).split(/\s+/);
  let first = words.shift() || "";
  while (words.length && g.measureText(first + " " + words[0]).width <= width) first += " " + words.shift();
  return words.length ? [first, words.join(" ")] : [first];
}
function rounded(g, x, y, w, hh, r) {
  g.beginPath();
  g.roundRect(x, y, w, hh, r);
}
function card(g, p, x, y, colour, picture) {
  rounded(g, x, y, CARD_W, CARD_H, 14);
  g.fillStyle = "#fff";
  g.fill();
  g.lineWidth = 2.5;
  g.strokeStyle = colour;
  g.stroke();
  const cx = x + CARD_W / 2, cy = y + 56, r = 40;
  const tint = TINT[String(p.gender || "").toLowerCase()] || SOFT;
  g.save();
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.clip();
  g.fillStyle = tint + "2e";
  g.fillRect(cx - r, cy - r, r * 2, r * 2);
  if (picture) {
    const side = Math.min(picture.width, picture.height);
    g.drawImage(picture, (picture.width - side) / 2, (picture.height - side) / 2, side, side, cx - r, cy - r, r * 2, r * 2);
  } else text(g, String(p.name || "?").trim().charAt(0).toUpperCase(), cx, cy + 11, { font: display(32), colour: tint, align: "center" });
  g.restore();
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.lineWidth = 2;
  g.strokeStyle = p.dod ? "#9a9a9a" : tint;
  g.stroke();
  if (p.serial != null) {
    g.beginPath();
    g.arc(x + CARD_W - 16, y + 16, 12, 0, Math.PI * 2);
    g.fillStyle = colour;
    g.fill();
    text(g, p.serial, x + CARD_W - 16, y + 20, { font: body(11, 700), colour: "#fff", align: "center" });
  }
  const lines = nameLines(g, p.name || "Unnamed", CARD_W - 14);
  lines.forEach((l, i) => text(g, l, cx, y + 120 + i * 17, { font: body(13, 700), align: "center", max: CARD_W - 14 }));
  const when2 = years(p);
  if (when2) text(g, when2, cx, y + 160, { font: body(11), colour: SOFT, align: "center", max: CARD_W - 10 });
}
function families(top) {
  const out = [], branches = [];
  const visit = (node, colour) => {
    out.push({ node, colour });
    for (const kid of node.kids) {
      let own = colour;
      if (node === top) {
        own = BRANCHES[branches.length % BRANCHES.length];
        branches.push({ name: kid.person.name || "Unnamed", colour: own });
      }
      visit(kid, own);
    }
  };
  visit(top, GREEN);
  return { all: out, branches };
}
async function loadPictures(people) {
  const got = /* @__PURE__ */ new Map();
  if (readLocal().cardPics === false) return got;
  await Promise.all(people.filter((p) => p.image).map(async (p) => {
    try {
      const url2 = await pictureUrl(p.image, { thumb: true });
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = url2;
      await img.decode();
      got.set(p, img);
    } catch (e) {
    }
  }));
  return got;
}
async function draw(hooks) {
  const doc = hooks.doc();
  const members = [...hooks.members()].sort((a, b) => (a.serial ?? 0) - (b.serial ?? 0));
  const top = layout(doc.rootPerson, 4, 1e9);
  const { all: all2, branches } = families(top);
  const pictures = await loadPictures(all2.flatMap((f) => f.node.couple));
  await Promise.all([document.fonts.load(display(32)), document.fonts.load(body(13, 700))]).catch(() => {
  });
  const generations = /* @__PURE__ */ new Map();
  for (const m of members) generations.set(m.generation, (generations.get(m.generation) || 0) + 1);
  const sideRows = generations.size + branches.length + 10;
  const treeW = Math.max(700, top.w), tall = Math.max(top.h, sideRows * ROW + 40);
  const listCols = Math.max(1, Math.ceil(members.length * ROW / Math.max(tall - 40, 400)));
  const perCol = Math.ceil(members.length / listCols);
  const inner = Math.max(tall, perCol * ROW + 40);
  const W = MARGIN * 4 + listCols * COL + treeW + COL, H = HEAD + inner + MARGIN;
  const scale = Math.min(2, Math.sqrt(MAX_PIXELS / (W * H)), MAX_SIDE / W, MAX_SIDE / H);
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(W * scale);
  canvas.height = Math.floor(H * scale);
  const g = canvas.getContext("2d");
  g.scale(scale, scale);
  g.fillStyle = PAPER;
  g.fillRect(0, 0, W, H);
  g.fillStyle = GREEN;
  g.fillRect(0, 0, W, HEAD - 40);
  const title = `${doc.familyName || "Family"} Family Tree`.replace(/family family/i, "Family");
  text(g, title.toUpperCase(), W / 2, 62, { font: display(44), colour: "#fff", align: "center", max: W - 80 });
  if (doc.tagline) text(g, doc.tagline, W / 2, 90, { font: body(15), colour: "#dbe9e1", align: "center", max: W - 80 });
  const heading = (label, x, y2) => {
    text(g, label.toUpperCase(), x, y2, { font: display(18), colour: GREEN });
    g.fillStyle = GREEN;
    g.fillRect(x, y2 + 7, COL - 20, 2);
  };
  heading("People", MARGIN, HEAD);
  members.forEach((m, i) => {
    const x = MARGIN + Math.floor(i / perCol) * COL, y2 = HEAD + 30 + i % perCol * ROW;
    text(g, m.serial ?? "", x + 26, y2, { font: body(11, 700), colour: GREEN, align: "right" });
    text(g, m.name || "Unnamed", x + 34, y2, { max: COL - 54 });
  });
  const right = W - MARGIN - COL + 20;
  heading("Generations", right, HEAD);
  let y = HEAD + 30;
  for (const [gen, count] of [...generations].sort((a, b) => a[0] - b[0])) {
    text(g, `Generation ${gen}`, right, y);
    text(g, count, right + COL - 20, y, { font: body(12, 700), align: "right" });
    y += ROW;
  }
  const key = (label, rows) => {
    y += 24;
    heading(label, right, y);
    y += 30;
    for (const r of rows) {
      g.fillStyle = r.colour;
      rounded(g, right, y - 10, 14, 12, 3);
      g.fill();
      text(g, r.name, right + 22, y, { max: COL - 44 });
      y += ROW;
    }
  };
  if (branches.length) key("Branches", branches);
  key("Key", [{ name: "Male", colour: TINT.male }, { name: "Female", colour: TINT.female }, { name: "Deceased", colour: "#9a9a9a" }]);
  g.translate(MARGIN * 2 + listCols * COL + (treeW - top.w) / 2, HEAD);
  for (const { node, colour } of all2) {
    const link = linkTo(node);
    if (!link) continue;
    g.strokeStyle = node.parent === top ? GREEN : colour;
    g.lineWidth = 2.5;
    if (link.box) {
      rounded(g, link.box.x, link.box.y, link.box.width, link.box.height, 20);
      g.stroke();
    }
    g.stroke(new Path2D(link.path));
  }
  for (const { node, colour } of all2) {
    node.couple.forEach((p, i) => {
      const x = node.x + i * (CARD_W + 8);
      if (i) {
        g.fillStyle = colour;
        g.fillRect(x - 8, node.y + 56, 8, 3);
      }
      card(g, p, x, node.y, colour, pictures.get(p));
    });
  }
  return { canvas, w: W, h: H };
}
const blobOf = (canvas, type, quality) => new Promise((res, rej) => canvas.toBlob((b) => b ? res(b) : rej(new Error("too large")), type, quality));
async function pdfOf({ canvas, w, h: height }) {
  const jpeg = await blobOf(canvas, "image/jpeg", 0.92);
  const k = Math.min(0.75, 14400 / Math.max(w, height));
  const pw = (w * k).toFixed(2), ph = (height * k).toFixed(2);
  const draw2 = `q ${pw} 0 0 ${ph} 0 0 cm /I Do Q`;
  const objects = [
    ["<< /Type /Catalog /Pages 2 0 R >>"],
    ["<< /Type /Pages /Kids [3 0 R] /Count 1 >>"],
    [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /I 4 0 R >> >> /Contents 5 0 R >>`],
    [`<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.size} >>
stream
`, jpeg, "\nendstream"],
    [`<< /Length ${draw2.length} >>
stream
${draw2}
endstream`]
  ];
  const parts2 = [], offsets = [];
  let length = 0;
  const add = (part) => {
    parts2.push(part);
    length += part.size ?? part.length;
  };
  add("%PDF-1.4\n");
  objects.forEach((o, i) => {
    offsets.push(length);
    add(`${i + 1} 0 obj
`);
    o.forEach(add);
    add("\nendobj\n");
  });
  const xref = length;
  add(`xref
0 ${objects.length + 1}
0000000000 65535 f 
${offsets.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("")}`);
  add(`trailer
<< /Size ${objects.length + 1} /Root 1 0 R >>
startxref
${xref}
%%EOF`);
  return new Blob(parts2, { type: "application/pdf" });
}
async function save(kind, name) {
  try {
    const blob = kind === "pdf" ? await pdfOf(sheet) : await blobOf(sheet.canvas, "image/png");
    const a = h("a", { href: URL.createObjectURL(blob), download: `${name}.${kind}` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
    note("Saved");
  } catch (e) {
    note("Save failed");
  }
}
function closePoster() {
  if (!box) return;
  document.removeEventListener("keydown", onKey, true);
  box.remove();
  box = sheet = null;
}
async function openPoster(hooks) {
  var _a2;
  if (box || !((_a2 = hooks.doc()) == null ? void 0 : _a2.rootPerson)) return;
  const stage2 = h("div", { class: "po-stage" }, h("p", {}, "Drawing…"));
  const name = String(hooks.doc().familyName || "family").replace(/[^\p{L}\p{N}]+/gu, "-");
  const setZoom = (z) => {
    if (!sheet) return;
    const cx = (stage2.scrollLeft + stage2.clientWidth / 2) / zoom, cy = (stage2.scrollTop + stage2.clientHeight / 2) / zoom;
    zoom = Math.min(2, Math.max(0.05, z));
    sheet.canvas.style.width = sheet.w * zoom + "px";
    stage2.scrollTo(cx * zoom - stage2.clientWidth / 2, cy * zoom - stage2.clientHeight / 2);
  };
  const fit = () => setZoom(Math.min((stage2.clientWidth - 16) / sheet.w, (stage2.clientHeight - 16) / sheet.h));
  const button = (ic, tip2, onclick, label) => h(
    "button",
    { type: "button", class: "po-btn", title: tip2, "aria-label": tip2, onclick },
    h("i", { class: "fas fa-" + ic, "aria-hidden": "true" }),
    label || null
  );
  const tools = [
    button("minus", "Zoom out", () => setZoom(zoom / 1.3)),
    button("expand", "Fit screen", () => sheet && fit()),
    button("plus", "Zoom in", () => setZoom(zoom * 1.3)),
    button("image", "Save image", () => save("png", name), "Image"),
    button("file-pdf", "Save PDF", () => save("pdf", name), "PDF")
  ];
  tools.slice(3).forEach((b) => {
    b.disabled = true;
    b.classList.add("po-save");
  });
  box = h(
    "div",
    { class: "poster", role: "dialog", "aria-modal": "true", "aria-label": "Family poster" },
    h("div", { class: "po-bar" }, tools, button("xmark", "Close", closePoster)),
    stage2
  );
  onKey = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closePoster();
    }
  };
  document.addEventListener("keydown", onKey, true);
  document.body.append(box);
  let from = null;
  stage2.onpointerdown = (e) => {
    if (e.pointerType === "mouse") from = { x: e.clientX + stage2.scrollLeft, y: e.clientY + stage2.scrollTop };
  };
  stage2.onpointermove = (e) => {
    if (from && e.buttons) stage2.scrollTo(from.x - e.clientX, from.y - e.clientY);
  };
  const mine = box;
  try {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const drawn = await draw(hooks);
    if (box !== mine) return;
    sheet = drawn;
    stage2.replaceChildren(sheet.canvas);
    zoom = 1;
    setZoom(Math.max(0.35, Math.min(1, (stage2.clientWidth - 16) / sheet.w)));
    stage2.scrollTo((stage2.scrollWidth - stage2.clientWidth) / 2, 0);
    tools.slice(3).forEach((b) => {
      b.disabled = false;
    });
  } catch (e) {
    console.error(e);
    stage2.replaceChildren(h("p", {}, "Poster failed"));
  }
}
const all = (sel) => [...document.querySelectorAll(sel)];
const one = (sel) => document.querySelector(sel);
const shown = (el) => !!el && el.getClientRects().length > 0;
const click = (sel) => () => {
  var _a2;
  return (_a2 = one(sel)) == null ? void 0 : _a2.click();
};
let home = "tree";
let leaving = 0;
function warn() {
  note("Back again exits");
  leaving = setTimeout(() => {
    leaving = 0;
    soon();
  }, 3500);
}
function openLayers() {
  var _a2;
  const found = [];
  const add = (open, key, close) => {
    if (open) found.push([key, close]);
  };
  add(!leaving, "app", warn);
  const view = (_a2 = one(".container")) == null ? void 0 : _a2.getAttribute("data-view");
  add(view && view !== home, "view", click(`.view-btn[data-view="${home}"]`));
  add(shown(one(".focus-exit")), "focus", click(".focus-exit"));
  add(one("#filterPanel:not([hidden])"), "search", click("#searchToggleBtn"));
  add(shown(one("#backToResultsBtn")) && one("#filterPanel:not([hidden])"), "results", click("#backToResultsBtn"));
  add(one("#dataPanel:not([hidden])"), "data", click("#dataBtn"));
  add(one(".container[data-edit]"), "edit", click("#editModeBtn"));
  for (const btn of all('.more-btn[aria-expanded="true"]')) add(shown(btn), btn, () => btn.click());
  add(one("#modal.show"), "modal", () => window.closeModal());
  add(one("#linkModal.show"), "link", () => window.closeLinkModal());
  for (const box2 of all(".auth-overlay")) {
    const x = box2.querySelector(".auth-x");
    add(x, box2, () => x.click());
  }
  add(one(".chip-menu:not([hidden])"), "chip", () => {
    one(".chip-menu").hidden = true;
  });
  add(one(".poster"), "poster", closePoster);
  add(one(".movie"), "movie", closeMovie);
  add(one(".movie:not(.choosing)"), "playing", click(".mv-controls button"));
  add(one("#photoViewer:not([hidden])"), "photo", click("#pvClose"));
  add(one(".ui-pop"), "pop", closePop);
  return found;
}
let stack = [];
let depth = 0;
let moving = null;
let waiting = false;
function read$1() {
  const now = new Map(openLayers());
  stack = stack.filter(([key]) => now.has(key)).map(([key]) => [key, now.get(key)]);
  for (const [key, close] of now) if (!stack.some((l) => l[0] === key)) stack.push([key, close]);
  stack.sort((a, b) => (b[0] === "app") - (a[0] === "app"));
}
function go(delta, then) {
  moving = then || (() => {
  });
  history.go(delta);
}
function sync$1() {
  waiting = false;
  if (moving) return;
  read$1();
  if (depth > stack.length) {
    go(stack.length - depth);
    return;
  }
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  while (depth < stack.length) history.pushState({ layer: ++depth }, "");
}
function soon() {
  if (waiting) return;
  waiting = true;
  setTimeout(sync$1);
}
window.addEventListener("popstate", (e) => {
  var _a2;
  depth = ((_a2 = e.state) == null ? void 0 : _a2.layer) || 0;
  if (moving) {
    const then = moving;
    moving = null;
    then();
    soon();
    return;
  }
  read$1();
  while (stack.length > depth) stack.pop()[1]();
  soon();
});
function reload() {
  if (!depth) return location.reload();
  go(-depth, () => location.reload());
}
function initBack(startView) {
  var _a2;
  home = startView;
  new MutationObserver(soon).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "hidden", "style", "aria-expanded", "data-view", "data-edit"] });
  document.addEventListener("click", soon);
  document.addEventListener("keydown", soon);
  if ((_a2 = history.state) == null ? void 0 : _a2.layer) go(-history.state.layer);
  soon();
}
const POINTER_URL = "https://aquibahmed21.github.io/server/server-url.json";
const SESSION_KEY = "fam_session";
const ROOT_FAMILY_KEY = "fam_root_family";
const PUBLIC_FAMILY_KEY = "fam_public_family";
const CHOOSE_FAMILY = "Choose a family";
const FAMILY_NAME_KEY = "fam_family_name";
const NOTICE_KEY = "fam_notice";
const CACHE_PREFIX = "familyTree2";
try {
  Object.keys(localStorage).filter((k) => k.startsWith("familyTreeData")).forEach((k) => localStorage.removeItem(k));
} catch (e) {
}
const store = {
  get(k) {
    try {
      return localStorage.getItem(k);
    } catch (e) {
      return null;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, v);
    } catch (e) {
    }
  },
  del(k) {
    try {
      localStorage.removeItem(k);
    } catch (e) {
    }
  }
};
let serverBase = null;
async function resolveServer(force) {
  if (!force && serverBase) return serverBase;
  if (!force) {
    try {
      serverBase = sessionStorage.getItem("serverBase");
    } catch (e) {
    }
    if (serverBase) return serverBase;
  }
  const r = await fetch(POINTER_URL + "?t=" + Date.now(), { cache: "no-store" });
  if (!r.ok) throw new Error("Could not find the server (pointer HTTP " + r.status + ")");
  const p = await r.json();
  if (!p.server_url) throw new Error("The server is offline right now");
  serverBase = String(p.server_url).replace(/\/+$/, "");
  try {
    sessionStorage.setItem("serverBase", serverBase);
  } catch (e) {
  }
  return serverBase;
}
const currentServerBase = () => serverBase;
function tokenExpiry(token) {
  try {
    const b = String(token).split(".")[0].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(b + "=".repeat((4 - b.length % 4) % 4))).e || 0;
  } catch (e) {
    return 0;
  }
}
function getSession() {
  let s = null;
  try {
    s = JSON.parse(store.get(SESSION_KEY));
  } catch (e) {
  }
  if (!s || !s.token) return null;
  if (tokenExpiry(s.token) < Date.now()) {
    clearSession();
    return null;
  }
  return s;
}
function setSession(s) {
  store.set(SESSION_KEY, JSON.stringify(s));
}
function clearSession() {
  store.del(SESSION_KEY);
  store.del(ROOT_FAMILY_KEY);
}
function leaveNotice(text2) {
  try {
    sessionStorage.setItem(NOTICE_KEY, text2);
  } catch (e) {
  }
}
function currentFamily() {
  const s = getSession();
  if (!s) return store.get(PUBLIC_FAMILY_KEY);
  return s.role === "root" ? store.get(ROOT_FAMILY_KEY) : s.family;
}
function forgetMissingFamily() {
  if (getSession()) return false;
  store.del(PUBLIC_FAMILY_KEY);
  store.del(FAMILY_NAME_KEY);
  const fl = document.getElementById("familyLabel");
  if (fl) fl.textContent = CHOOSE_FAMILY;
  return true;
}
function uiRole() {
  const s = getSession();
  return !s ? "reader" : s.role === "viewer" ? "reader" : s.role;
}
const canWrite = () => {
  var _a2;
  return ["writer", "admin", "root"].includes((_a2 = getSession()) == null ? void 0 : _a2.role);
};
const familyPath = () => (getSession() ? "/family/" : "/public/family/") + currentFamily();
const localKey = () => CACHE_PREFIX + (getSession() ? "" : ":public") + ":" + currentFamily();
async function serverFetch(path, options = {}, { auth = true } = {}) {
  const attempt = async (force) => {
    const base = await resolveServer(force);
    const headers = { ...options.headers || {} };
    const s = getSession();
    if (auth && s) headers.Authorization = "Bearer " + s.token;
    const res2 = await fetch(base + path, { ...options, headers });
    if (res2.status === 530 || res2.status === 502) throw new Error("tunnel " + res2.status);
    return res2;
  };
  let res;
  try {
    res = await attempt(false);
  } catch (e) {
    res = await attempt(true);
  }
  if (res.status === 401 && auth && getSession()) {
    clearSession();
    purgePrivateCaches();
    leaveNotice("Your session ended. Please sign in again.");
    reload();
    throw new Error("login required");
  }
  return res;
}
async function api(path, method = "GET", body2) {
  const res = await serverFetch(path, body2 === void 0 ? { method } : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body2) });
  let out = null;
  try {
    out = await res.json();
  } catch (e) {
  }
  if (!res.ok) throw new Error((out == null ? void 0 : out.error) || "server answered " + res.status);
  return out;
}
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(kid));
  return el;
}
function overlay(title, body2, { closable = true, onClose, leave } = {}) {
  const close = () => {
    box2.remove();
    onClose == null ? void 0 : onClose();
  };
  const dismiss = leave ? async () => {
    if (await leave()) close();
  } : close;
  const box2 = h(
    "div",
    { class: "auth-overlay", role: "dialog", "aria-modal": "true" },
    h(
      "div",
      { class: "auth-card" },
      h("div", { class: "auth-head" }, h("h2", {}, title), closable ? h("button", { class: "auth-x", type: "button", "aria-label": "Close", onclick: dismiss }, "×") : null),
      body2
    )
  );
  if (closable) box2.addEventListener("click", (e) => {
    if (e.target === box2) dismiss();
  });
  document.body.append(box2);
  return { box: box2, close };
}
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const status = () => h("p", { class: "auth-msg", role: "status" });
const say = (el, text2, bad = true) => {
  el.textContent = text2;
  el.classList.toggle("ok", !bad);
};
function purgePrivateCaches() {
  try {
    for (const k of Object.keys(localStorage))
      if (k.startsWith(CACHE_PREFIX + ":") && !k.startsWith(CACHE_PREFIX + ":public:")) localStorage.removeItem(k);
  } catch (e) {
  }
}
let loginBox = null;
const pinInput = (placeholder) => h("input", { class: "auth-input usr-pin", type: "text", inputmode: "numeric", placeholder, autocomplete: "off", required: true });
function showLogin(message, invite) {
  if (loginBox) {
    say(loginBox.msg, message || "");
    return;
  }
  const msg = status();
  const id = h("input", { class: "auth-input", placeholder: "Family or name", value: store.get(PUBLIC_FAMILY_KEY) || "", autocomplete: "off", autocapitalize: "none", spellcheck: "false", required: true });
  const pin = pinInput("PIN");
  const who = h("input", { class: "auth-input", placeholder: "Name", autocomplete: "name", hidden: true });
  const go2 = h("button", { class: "auth-btn", type: "submit" }, "Sign in");
  if (invite == null ? void 0 : invite.name) {
    who.value = invite.name;
    who.hidden = false;
  }
  const form = h("form", { class: "auth-form" }, id, pin, who, go2, msg);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    go2.disabled = true;
    say(msg, "");
    try {
      const r = await serverFetch("/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: id.value, pin: pin.value, user: who.value }) }, { auth: false });
      const out = await r.json().catch(() => ({}));
      if (r.status === 409) {
        who.hidden = false;
        who.focus();
        say(msg, "Name needed");
        go2.disabled = false;
        return;
      }
      if (!r.ok) throw new Error(out.error || "sign-in failed (" + r.status + ")");
      setSession({ token: out.token, role: out.role, family: out.family, familyName: out.familyName, label: out.label, person: out.person ?? null });
      if (out.role === "root" && !store.get(ROOT_FAMILY_KEY) && store.get(PUBLIC_FAMILY_KEY)) store.set(ROOT_FAMILY_KEY, store.get(PUBLIC_FAMILY_KEY));
      reload();
    } catch (err) {
      say(msg, err.message);
      go2.disabled = false;
      pin.value = "";
      (who.hidden ? pin : who).focus();
    }
  });
  const o = overlay("Sign in", form, { onClose: () => {
    loginBox = null;
  } });
  loginBox = { close: o.close, msg };
  if (message) say(msg, message);
  setTimeout(() => (id.value ? pin : id).focus(), 50);
}
function logout(notice) {
  clearSession();
  purgePrivateCaches();
  if (typeof notice === "string" && notice) leaveNotice(notice);
  reload();
}
async function openFamilyChooser(blocking = false) {
  var _a2;
  const msg = status();
  const list = h("div", { class: "acct-actions" }, h("p", { class: "auth-hint" }, "Loading…"));
  const body2 = h("div", { class: "auth-form acct" }, list, msg);
  const o = overlay(CHOOSE_FAMILY, body2, { closable: !blocking });
  try {
    const r = await serverFetch("/public/families", {}, { auth: false });
    if (!r.ok) throw new Error("server answered " + r.status);
    const fams = await r.json();
    const create = ((_a2 = getSession()) == null ? void 0 : _a2.role) === "root" ? [action("plus", "New family", openNewFamily)] : [];
    if (!fams.length) {
      list.replaceChildren(...create, h("p", { class: "auth-hint" }, "No families"));
      return o;
    }
    const pick2 = (f) => {
      const s = getSession();
      store.set((s == null ? void 0 : s.role) === "root" ? ROOT_FAMILY_KEY : PUBLIC_FAMILY_KEY, f.id);
      store.set(FAMILY_NAME_KEY, f.name);
      reload();
    };
    if (blocking && fams.length === 1) {
      pick2(fams[0]);
      return o;
    }
    list.replaceChildren(...create, ...fams.map((f) => action("people-roof", f.name, () => pick2(f))));
  } catch (err) {
    list.replaceChildren();
    say(msg, "Could not load the families: " + err.message);
  }
  return o;
}
function formDialog(title, fields, label, submit) {
  const go2 = h("button", { class: "auth-btn", type: "submit" }, label);
  const msg = status();
  const form = h("form", { class: "auth-form" }, ...fields, go2, msg);
  const o = overlay(title, form);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    go2.disabled = true;
    say(msg, "");
    try {
      await submit({ msg, close: o.close });
    } catch (err) {
      say(msg, err.message);
      go2.disabled = false;
    }
  });
  setTimeout(() => fields[0].focus(), 50);
}
const nameInput = (value2 = "") => h("input", { class: "auth-input", placeholder: "Family name", maxlength: 80, value: value2, autocomplete: "off", required: true });
function openNewFamily() {
  const name = nameInput();
  formDialog("New family", [name], "Create", async () => {
    const out = await api("/families", "POST", { name: name.value.trim() });
    store.set(ROOT_FAMILY_KEY, out.id);
    store.set(FAMILY_NAME_KEY, name.value.trim());
    reload();
  });
}
function openRenameFamily(id) {
  const name = nameInput(store.get(FAMILY_NAME_KEY) || id);
  formDialog("Rename family", [name], "Save", async () => {
    await api("/family/" + encodeURIComponent(id), "PATCH", { name: name.value.trim() });
    store.set(FAMILY_NAME_KEY, name.value.trim());
    reload();
  });
}
function openDeleteFamily(id) {
  const current = store.get(FAMILY_NAME_KEY) || id;
  const name = nameInput();
  name.placeholder = "Type " + current;
  formDialog("Delete family", [name], "Delete", async () => {
    if (name.value.trim() !== current) throw new Error("Name differs");
    await api("/family/" + encodeURIComponent(id), "DELETE");
    [ROOT_FAMILY_KEY, PUBLIC_FAMILY_KEY, FAMILY_NAME_KEY, CACHE_PREFIX + ":" + id].forEach(store.del);
    reload();
  });
}
function openChangePin() {
  const current = pinInput("Current PIN"), next2 = pinInput("New PIN");
  formDialog("Change PIN", [current, next2], "Save", async ({ msg, close }) => {
    const out = await api("/auth/change-pin", "POST", { current: current.value, pin: next2.value });
    setSession({ ...getSession(), token: out.token });
    say(msg, "PIN changed", false);
    setTimeout(close, 900);
  });
}
function mountAccountUI() {
  const s = getSession();
  const btn = document.getElementById("acctBtn");
  const famBtn = document.getElementById("familyBtn");
  if (btn) {
    document.getElementById("acctLabel").textContent = s ? `${s.label} · ${s.role}` : "Sign in";
    btn.querySelector("i").className = "fas " + (s ? "fa-user-circle" : "fa-right-to-bracket");
    btn.title = s ? "Account" : "Sign in";
    btn.hidden = false;
    btn.onclick = s ? openAccount : () => showLogin();
  }
  if (famBtn && (!s || s.role === "root")) {
    const fam = currentFamily();
    document.getElementById("familyLabel").textContent = fam ? store.get(FAMILY_NAME_KEY) || fam : CHOOSE_FAMILY;
    famBtn.hidden = false;
    famBtn.onclick = () => openFamilyChooser(false);
  }
  let notice = null;
  try {
    notice = sessionStorage.getItem(NOTICE_KEY);
    sessionStorage.removeItem(NOTICE_KEY);
  } catch (e) {
  }
  if (notice) showLogin(notice);
}
const icon = (name) => h("i", { class: "fas fa-" + name });
const action = (iconName, text2, fn, cls = "") => h(
  "button",
  { type: "button", class: "acct-action " + cls, onclick: fn },
  h("span", { class: "acct-action-ico" }, icon(iconName)),
  h("span", { class: "acct-action-txt" }, text2),
  icon("chevron-right")
);
function openAccount() {
  const s = getSession();
  if (!s) return;
  const msg = status();
  const body2 = h("div", { class: "auth-form acct" });
  const o = overlay("Account", body2);
  const fam = s.role === "root" ? currentFamily() : s.family;
  const famName = s.role === "root" ? fam || "All families" : s.familyName || s.family;
  const initial = (s.label || "?").trim().charAt(0).toUpperCase();
  const actions = [
    ["writer", "admin", "root"].includes(s.role) && fam ? action(s.role === "writer" ? "clock-rotate-left" : "inbox", s.role === "writer" ? "History" : "Suggestions & history", () => {
      o.close();
      __vitePreload(() => Promise.resolve().then(() => extras), true ? void 0 : void 0).then((m) => m.openManage());
    }) : null,
    action("key", "Change PIN", () => {
      o.close();
      openChangePin();
    }),
    s.role === "root" ? action("people-roof", "Switch family", () => {
      o.close();
      openFamilyChooser(false);
    }) : null,
    (s.role === "root" || s.role === "admin") && fam ? action("pen", "Rename family", () => {
      o.close();
      openRenameFamily(fam);
    }) : null,
    s.role === "root" && fam ? action("trash", "Delete family", () => {
      o.close();
      openDeleteFamily(fam);
    }, "danger") : null
  ].filter(Boolean);
  body2.append(
    h(
      "div",
      { class: "acct-profile" },
      h("span", { class: "acct-avatar" }, initial),
      h(
        "div",
        { class: "acct-who" },
        h("strong", {}, s.label || "Signed in"),
        h(
          "div",
          { class: "acct-tags" },
          h("span", { class: "acct-role " + s.role }, s.role),
          famName ? h("span", { class: "acct-fam" }, icon("people-roof"), famName) : null
        )
      )
    ),
    h("div", { class: "acct-actions" }, ...actions),
    action("right-from-bracket", "Log out", logout, "danger"),
    msg
  );
}
function adoptSharedFamily(id) {
  if (!id || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(id)) return;
  const s = getSession();
  if (!s) {
    if (store.get(PUBLIC_FAMILY_KEY) !== id) {
      store.set(PUBLIC_FAMILY_KEY, id);
      store.set(FAMILY_NAME_KEY, id);
    }
  } else if (s.role === "root") store.set(ROOT_FAMILY_KEY, id);
}
const MAX_PICTURE_BYTES = 25 * 1024 * 1024;
const ID_RE = /^[0-9a-f]{64}_\d+$/;
const isPictureId = (v) => typeof v === "string" && ID_RE.test(v);
let configuredFor = null;
const urls = /* @__PURE__ */ new Map();
async function ready() {
  const s = getSession();
  await resolveServer();
  const key = ((s == null ? void 0 : s.token) ?? "visitor") + "|" + currentServerBase();
  if (configuredFor !== key) {
    await configureFiles({ base: () => currentServerBase() || "", token: () => {
      var _a2;
      return ((_a2 = getSession()) == null ? void 0 : _a2.token) ?? null;
    }, storable: true, project: "family" });
    configuredFor = key;
  }
}
async function uploadPicture(file, onProgress) {
  if (!getSession()) throw new Error("Sign in to add pictures");
  if (!/^image\//.test(file.type)) throw new Error(file.name + " is not a picture");
  if (file.size > MAX_PICTURE_BYTES) throw new Error(file.name + " is bigger than 25 MB");
  await ready();
  const [id, thumb] = await Promise.all([hashBlob(file), makeThumbnail(file).catch(() => null)]);
  await Files.upload(file, onProgress, id, thumb);
  return id;
}
function pictureUrl(ref, { thumb = false } = {}) {
  if (!isPictureId(ref)) return Promise.resolve(/^https?:\/\//i.test(ref) ? ref : null);
  const key = (thumb ? "thumb:" : "full:") + ref;
  let p = urls.get(key);
  if (!p) {
    p = load(ref, thumb).catch((e) => {
      urls.delete(key);
      throw e;
    });
    urls.set(key, p);
  }
  return p;
}
async function load(id, thumb) {
  const d = await store$1.detail(id);
  if (d.blob) return URL.createObjectURL(d.blob);
  if (thumb && d.thumbnail) return URL.createObjectURL(d.thumbnail);
  await ready();
  if (thumb && Number(id.split("_")[1]) > THUMB_MIN_FILE_BYTES) {
    const t = await Files.fetchThumbnail(id).catch(() => null);
    if (t) {
      store$1.putThumbnail(id, t).catch(() => {
      });
      return URL.createObjectURL(t);
    }
  }
  return URL.createObjectURL(await Files.fetch(id));
}
function hydratePictures(root = document) {
  root.querySelectorAll("img[data-picture]").forEach((img) => {
    const ref = img.dataset.picture;
    if (!ref || img.dataset.state) return;
    img.dataset.state = "loading";
    pictureUrl(ref, { thumb: img.dataset.size !== "full" }).then((u) => {
      if (!u) throw new Error("no picture");
      img.src = u;
      img.dataset.state = "ready";
    }).catch(() => {
      var _a2;
      img.dataset.state = "failed";
      img.hidden = true;
      (_a2 = img.nextElementSibling) == null ? void 0 : _a2.removeAttribute("hidden");
    });
  });
}
const SKIP = ["serial", "spouses", "children", "links", "coParent", "_scope"];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const branch = (p, out = []) => {
  const { spouses, children, ...own } = p;
  out.push(own);
  [...spouses || [], ...children || []].forEach((x) => branch(x, out));
  return out;
};
function tidy(doc) {
  if (!doc || !isObject(doc.rootPerson)) {
    if (doc) delete doc.rootPerson;
    return doc;
  }
  (function walk(p, depth2) {
    for (const key of Object.keys(p)) {
      const v = p[key];
      if (key === "spouses" || key === "children") {
        p[key] = Array.isArray(v) && depth2 < 80 ? v.filter(isObject) : [];
        p[key].forEach((x) => walk(x, depth2 + 1));
      } else if (key === "links") p[key] = Array.isArray(v) ? v.filter(isObject) : [];
      else if (key === "photos") p[key] = Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
      else if (key === "serial" || key === "coParent") {
        if (Number.isFinite(Number(v))) p[key] = Number(v);
        else delete p[key];
      } else if (typeof v === "number") p[key] = v ? String(v) : "";
      else if (typeof v !== "string") delete p[key];
    }
  })(doc.rootPerson, 0);
  return doc;
}
function index(doc) {
  const map = /* @__PURE__ */ new Map();
  (function walk(p, parent, rel) {
    if (!p) return;
    map.set(p.serial, { p, parent, rel });
    (p.spouses || []).forEach((s) => walk(s, p, "spouse"));
    (p.children || []).forEach((c) => walk(c, p, "child"));
  })(doc == null ? void 0 : doc.rootPerson, null, "");
  return map;
}
function docOps(before, after, path, ops) {
  if (same(before, after)) return;
  const nested = (isObject(before) || before === void 0) && (isObject(after) || after === void 0);
  if (path.length < 3 && nested) {
    for (const k of /* @__PURE__ */ new Set([...Object.keys(before || {}), ...Object.keys(after || {})])) docOps(before == null ? void 0 : before[k], after == null ? void 0 : after[k], [...path, k], ops);
  } else ops.push({ op: "doc", path, value: after, was: before });
}
function diffOps(saved, next2, writer) {
  var _a2;
  const before = index(saved), after = index(next2);
  const ops = [];
  for (const [serial, { p, parent, rel }] of after) {
    const old = (_a2 = before.get(serial)) == null ? void 0 : _a2.p;
    if (!old) {
      if (parent && before.has(parent.serial)) ops.push({ op: "add", parent: parent.serial, rel, person: p });
      continue;
    }
    const set = {}, unset = [], was = {};
    const note2 = (k) => {
      if (k in old) was[k] = old[k];
    };
    for (const k of Object.keys(p)) if (!SKIP.includes(k) && !same(p[k], old[k])) {
      set[k] = p[k];
      note2(k);
    }
    for (const k of Object.keys(old)) if (!SKIP.includes(k) && !(k in p)) {
      unset.push(k);
      note2(k);
    }
    if (p.coParent != null && p.coParent !== old.coParent) {
      set.coParent = p.coParent;
      note2("coParent");
    }
    if (p.coParent == null && old.coParent != null) ops.push({ op: "unlink", serial, type: "coparent" });
    if (Object.keys(set).length || unset.length) ops.push({ op: "edit", serial, set, unset, was });
    const has = (list, l) => (list || []).some((x) => x.type === l.type && x.serial === l.serial);
    for (const l of p.links || []) if (!has(old.links, l)) ops.push({ op: "link", serial, type: l.type, other: l.serial });
    for (const l of old.links || []) if (!has(p.links, l)) ops.push({ op: "unlink", serial, type: l.type, other: l.serial });
  }
  if (writer) return ops;
  for (const [serial, { p, parent }] of before)
    if (!after.has(serial) && parent && after.has(parent.serial)) ops.push({ op: "delete", serial, was: branch(p) });
  for (const key of ["familyName", "tagline", "settings"]) docOps(saved == null ? void 0 : saved[key], next2[key], [key], ops);
  const olds = new Map(((saved == null ? void 0 : saved.events) || []).map((e) => [e.id, e]));
  for (const e of next2.events || []) {
    if (!same(olds.get(e.id), e)) ops.push({ op: "event", id: e.id, value: e, was: olds.get(e.id) ?? null });
    olds.delete(e.id);
  }
  for (const [id, e] of olds) ops.push({ op: "event", id, value: null, was: e });
  return ops;
}
function renumber(value2, ids) {
  if (Array.isArray(value2)) value2.forEach((v) => renumber(v, ids));
  else if (isObject(value2)) {
    for (const k of ["serial", "parent", "other", "coParent"]) if (ids[value2[k]] != null) value2[k] = ids[value2[k]];
    Object.values(value2).forEach((v) => renumber(v, ids));
  }
}
const read = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key)) || [];
  } catch (e) {
    return [];
  }
};
function createSync(cfg2) {
  let snapshot = "null";
  let waiting2 = null;
  let busy = null;
  let memory = null;
  const clashKey = () => cfg2.key() + ":clash";
  const queue = () => memory || read(cfg2.key());
  const store2 = (key, list) => {
    try {
      if (list.length) localStorage.setItem(key, JSON.stringify(list));
      else localStorage.removeItem(key);
      return true;
    } catch (e) {
      return false;
    }
  };
  const keepQueue = (list) => {
    memory = store2(cfg2.key(), list) ? null : list;
  };
  const tell = () => cfg2.state(queue().length, read(clashKey()));
  const addClashes = (list) => {
    if (list.length) store2(clashKey(), [...read(clashKey()), ...list.map((c) => ({ cid: crypto.randomUUID(), ...c }))]);
  };
  const unsaved = () => !!(memory == null ? void 0 : memory.length);
  const enqueue = (ops) => {
    const list = [...queue()];
    for (let i = 0; i < ops.length; i += 500) list.push({ id: crypto.randomUUID(), ops: JSON.parse(JSON.stringify(ops.slice(i, i + 500))) });
    keepQueue(list);
  };
  function apply(doc) {
    if (!cfg2.idle()) {
      waiting2 = doc;
      return;
    }
    waiting2 = null;
    tidy(doc);
    snapshot = JSON.stringify(doc);
    cfg2.show(doc);
  }
  function capture(extra = []) {
    const data2 = cfg2.data();
    const ops = [...diffOps(JSON.parse(snapshot), data2, cfg2.writer()), ...extra];
    if (ops.length) {
      enqueue(ops);
      snapshot = JSON.stringify(data2);
      tell();
    }
    return flush();
  }
  async function send() {
    let latest = null;
    for (let list = queue(); list.length; list = queue()) {
      const batch = list[0];
      let res;
      try {
        res = await cfg2.post(batch);
      } catch (e) {
        break;
      }
      if (res.status === 401 || res.status === 429 || res.status >= 500) break;
      const rest = queue().filter((b) => b.id !== batch.id);
      if (res.status >= 400) {
        addClashes([{ kind: "refused", reason: res.body.error || "refused", ops: batch.ops }]);
        keepQueue(rest);
        latest = await cfg2.fetch(0).catch(() => null);
        continue;
      }
      const { ids = {}, conflicts = [], doc, queued } = res.body;
      renumber(rest, ids);
      renumber(cfg2.data(), ids);
      const known = JSON.parse(snapshot);
      renumber(known, ids);
      snapshot = JSON.stringify(known);
      addClashes(conflicts.map((c) => ({ ...c, op: batch.ops[c.i] })));
      keepQueue(rest);
      if (queued) cfg2.queued();
      latest = doc;
    }
    if (latest && !queue().length) apply(latest);
  }
  function flush() {
    if (!busy) busy = send().finally(() => {
      busy = null;
      tell();
    });
    return busy;
  }
  return {
    capture,
    flush,
    /** The tree on screen now matches the server (just loaded, or replaced whole). */
    reset(doc) {
      snapshot = JSON.stringify(doc);
      waiting2 = null;
      flush();
    },
    /** Sends what waits, then takes other people's changes. */
    async refresh(since2) {
      await flush();
      if (queue().length || !cfg2.idle()) return;
      if (waiting2) return apply(waiting2);
      const doc = await cfg2.fetch(since2).catch(() => null);
      if (doc) apply(doc);
    },
    unsaved,
    pending: () => queue().length,
    conflicts: () => read(clashKey()),
    /** The person decided. `mine` sends their value again, over what is there now. */
    resolve(cid, mine) {
      const all2 = read(clashKey());
      const c = all2.find((x) => x.cid === cid);
      store2(clashKey(), all2.filter((x) => x.cid !== cid));
      if (c && mine) enqueue([again(c)]);
      tell();
      return flush();
    }
  };
}
function again(c) {
  const op = c.op;
  if (c.kind === "changed") return { ...op, force: true };
  if (op.op === "doc") return { ...op, was: c.theirs };
  if (op.op === "event") return { ...op, was: c.theirs ?? null };
  const k = c.field;
  const keeps = k in (op.set || {});
  return { op: "edit", serial: c.serial, set: keeps ? { [k]: op.set[k] } : {}, unset: keeps ? [] : [k], was: c.theirs === void 0 ? {} : { [k]: c.theirs } };
}
const TARGET = '[data-tip], [title], [aria-label]:is(button, a, input), [role="button"][aria-label]';
const HOVER_MS = 350, PRESS_MS = 450, LINGER_MS = 1600, MOVE_PX = 10;
const tip = document.createElement("div");
tip.className = "ui-tip";
tip.setAttribute("role", "tooltip");
tip.hidden = true;
document.body.append(tip);
let owner = null, timer = 0, press = null, swallow = false;
function textOf(el) {
  const title = el.getAttribute("title");
  if (title) {
    el.setAttribute("data-tip", title);
    if (!el.hasAttribute("aria-label") && !el.textContent.trim()) el.setAttribute("aria-label", title);
    el.removeAttribute("title");
  }
  return el.getAttribute("data-tip") || el.getAttribute("aria-label") || "";
}
function hide() {
  clearTimeout(timer);
  tip.hidden = true;
  owner = null;
}
function show(el, touch) {
  var _a2;
  const text2 = textOf(el);
  if (!text2 || !el.isConnected) return;
  if (!touch && ((_a2 = el.innerText) == null ? void 0 : _a2.trim().toLowerCase()) === text2.trim().toLowerCase()) return;
  tip.textContent = text2;
  tip.hidden = false;
  const a = el.getBoundingClientRect();
  const width = tip.offsetWidth, height = tip.offsetHeight;
  const above = a.top - height - 8;
  tip.style.left = Math.max(6, Math.min(a.left + a.width / 2 - width / 2, document.documentElement.clientWidth - width - 6)) + "px";
  tip.style.top = (above > 4 ? above : a.bottom + 8) + "px";
}
function later(el, ms) {
  clearTimeout(timer);
  timer = setTimeout(() => show(el), ms);
}
const targetOf = (node) => node instanceof Element ? node.closest(TARGET) : null;
document.addEventListener("pointerover", (e) => {
  if (e.pointerType === "touch") return;
  const el = targetOf(e.target);
  if (el === owner) return;
  hide();
  if (el) {
    owner = el;
    textOf(el);
    later(el, HOVER_MS);
  }
}, true);
document.addEventListener("focusin", (e) => {
  const el = targetOf(e.target);
  if (el && e.target.matches(":focus-visible") && !e.target.matches("input, textarea")) {
    hide();
    owner = el;
    later(el, HOVER_MS);
  }
});
document.addEventListener("focusout", hide);
document.addEventListener("pointerdown", (e) => {
  swallow = false;
  if (e.pointerType !== "touch") {
    clearTimeout(timer);
    tip.hidden = true;
    return;
  }
  hide();
  const el = targetOf(e.target);
  if (!el || el.matches("input, textarea")) return;
  textOf(el);
  press = { x: e.clientX, y: e.clientY };
  timer = setTimeout(() => {
    swallow = true;
    show(el, true);
  }, PRESS_MS);
}, true);
function release() {
  if (!press) return;
  press = null;
  clearTimeout(timer);
  if (!tip.hidden) timer = setTimeout(hide, LINGER_MS);
}
document.addEventListener("pointerup", release, true);
document.addEventListener("pointercancel", release, true);
document.addEventListener("pointermove", (e) => {
  if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > MOVE_PX) {
    press = null;
    hide();
  }
}, true);
document.addEventListener("scroll", hide, true);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") hide();
}, true);
document.addEventListener("click", (e) => {
  if (swallow) {
    swallow = false;
    e.preventDefault();
    e.stopImmediatePropagation();
  }
}, true);
document.addEventListener("contextmenu", (e) => {
  if (press && targetOf(e.target)) e.preventDefault();
}, true);
let X = null;
function initExtras(hooks) {
  X = hooks;
  refreshInboxBadge();
  markNewDot();
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const parseDate = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || "");
  return m ? { y: +m[1], m: +m[2], d: +m[3] } : null;
};
const fmt = (p) => formatYMD(p);
const startOfToday = () => {
  const t = /* @__PURE__ */ new Date();
  return new Date(t.getFullYear(), t.getMonth(), t.getDate());
};
const firstWord = (n) => String(n || "").trim().split(/\s+/)[0] || "";
const ordinal = (n) => {
  const s = ["th", "st", "nd", "rd"], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};
const isGone = (m) => !!(m && (m.dod && String(m.dod).trim() || String(m.status || "").toLowerCase() === "deceased"));
function phoneRow(phone) {
  const raw = String(phone || "").trim();
  const digits = raw.replace(/\D/g, "");
  if (!raw) return null;
  const box2 = h("span", { class: "ps-phone" }, h("span", {}, raw));
  if (digits.length >= 7) {
    const intl = digits.length === 10 ? "91" + digits : digits.replace(/^00/, "").replace(/^0(?=\d{10}$)/, "91");
    box2.append(
      h("a", { class: "ps-call", href: "tel:+" + intl, "aria-label": "Call" }, h("i", { class: "fas fa-phone" }), " Call"),
      h("a", { class: "ps-call wa", href: "https://wa.me/" + intl, target: "_blank", rel: "noopener", "aria-label": "WhatsApp" }, h("i", { class: "fab fa-whatsapp" }), " WhatsApp")
    );
  }
  return box2;
}
const pluralize = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
function nextOccurrence(p, from = startOfToday()) {
  for (let y = from.getFullYear(); y <= from.getFullYear() + 1; y++) {
    let d = new Date(y, p.m - 1, p.d);
    if (p.m === 2 && p.d === 29 && d.getMonth() !== 1) d = new Date(y, 1, 28);
    if (d >= from) return d;
  }
  return null;
}
const daysBetween = (a, b) => Math.round((b - a) / 864e5);
function shareLink(serial) {
  const u = new URL(location.href);
  u.search = "";
  u.hash = "";
  u.searchParams.set("family", currentFamily() || "");
  u.searchParams.set("person", String(serial));
  return u.toString();
}
const sharePerson = (m, btn) => shareUrl(shareLink(m.serial), (m.name || "Family member") + " · family tree", btn);
function inviteLink(name) {
  const u = new URL(location.href);
  u.search = "";
  u.hash = "";
  u.searchParams.set("family", currentFamily() || "");
  u.searchParams.set("name", name);
  u.searchParams.set("signin", "1");
  return u.toString();
}
async function shareUrl(url2, title, btn) {
  try {
    if (navigator.share) {
      await navigator.share({ title, url: url2 });
      return;
    }
  } catch (e) {
    if (e && e.name === "AbortError") return;
  }
  let ok = false;
  try {
    await navigator.clipboard.writeText(url2);
    ok = true;
  } catch (e) {
    const t = h("textarea", { style: "position:fixed;opacity:0" });
    t.value = url2;
    document.body.append(t);
    t.select();
    try {
      ok = document.execCommand("copy");
    } catch (e2) {
    }
    t.remove();
  }
  if (btn) {
    const old = btn.innerHTML;
    btn.innerHTML = ok ? '<i class="fas fa-check"></i> Link copied' : '<i class="fas fa-triangle-exclamation"></i> Could not copy';
    setTimeout(() => {
      btn.innerHTML = old;
    }, 1800);
  }
}
function openPerson(path) {
  const m = X.person(path);
  if (!m) return;
  const info = X.members().find((x) => x.path === path) || {};
  const gone = isGone(m);
  const born = parseDate(m.dob), died = parseDate(m.dod);
  const age = X.ageOf(m);
  const photos = [...new Set([m.image, ...Array.isArray(m.photos) ? m.photos : []].filter(isPictureId))];
  const avatar = h("div", { class: "ps-avatar " + (m.gender === "Female" ? "female" : "male") + (gone ? " deceased" : "") });
  if (m.image && isPictureId(m.image)) {
    avatar.append(h("img", { "data-picture": m.image, alt: "" }), h("span", { hidden: true }, (m.name || "?").charAt(0).toUpperCase()));
  } else avatar.textContent = (m.name || "?").trim().charAt(0).toUpperCase();
  const tags = [m.gender, m.maritalStatus, m.religion].filter(Boolean).map((t) => h("span", { class: "result-tag" }, t));
  tags.push(h("span", { class: "result-tag life " + (gone ? "deceased" : "alive") }, gone ? "Deceased" : "Alive"));
  const toMe = X.relationTerm(path);
  if (toMe) tags.unshift(h("span", { class: "result-tag me" }, toMe.self ? "You" : "Your " + toMe.term));
  const facts = [];
  const fact = (icon2, label, value2) => value2 ? facts.push(h("div", { class: "ps-fact" }, h("i", { class: "fas fa-" + icon2 }), h("span", { class: "ps-fact-l" }, label), h("span", { class: "ps-fact-v" }, value2))) : 0;
  fact("cake-candles", "Born", fmt(born) + (age != null && !gone ? ` (age ${age})` : ""));
  fact("dove", "Died", fmt(died) + (age != null && gone ? ` (aged ${age})` : ""));
  fact("ring", "Anniversary", fmt(parseDate(m.anniversary)));
  fact("phone", "Phone", phoneRow(m.phone));
  fact("envelope", "Email", m.email);
  fact("location-dot", "Place", m.address);
  fact("hashtag", "Serial", m.serial != null ? String(m.serial) : "");
  const relBox = h("div", { class: "ps-rels" });
  X.relationLines(info).forEach((l) => {
    const row = h("div", { class: "ps-rel" }, h("i", { class: "fas " + l.icon }));
    const sp = h("span", {});
    sp.innerHTML = l.text;
    row.append(sp);
    relBox.append(row);
  });
  const story = String(m.story || "").trim();
  const storyBox = story ? h("section", { class: "ps-section" }, h("h3", {}, "Life story"), ...story.split(/\n{2,}/).map((par) => h("p", { class: "ps-story" }, par))) : null;
  const notesBox = m.notes ? h("section", { class: "ps-section" }, h("h3", {}, "Notes"), h("p", { class: "ps-story" }, m.notes)) : null;
  const grid = photos.length ? h(
    "section",
    { class: "ps-section" },
    h("h3", {}, `Pictures (${photos.length})`),
    h("div", { class: "ps-grid" }, ...photos.map((id, i) => h(
      "button",
      { type: "button", class: "ps-pic", "aria-label": "Open picture " + (i + 1), onclick: () => X.openPhotoViewer(photos, i) },
      h("img", { "data-picture": id, alt: "", loading: "lazy" })
    )))
  ) : null;
  const shareBtn = h("button", { type: "button", class: "ps-btn" }, h("i", { class: "fas fa-share-nodes" }), " Share");
  shareBtn.onclick = () => sharePerson(m, shareBtn);
  const treeBtn = h("button", { type: "button", class: "ps-btn" }, h("i", { class: "fas fa-sitemap" }), " Show in tree");
  treeBtn.onclick = () => {
    o.close();
    X.setView("tree");
    X.navigate(path);
  };
  const meNow = X.me();
  const isMe = !!meNow && meNow.serial === m.serial;
  const meBtn = h("button", { type: "button", class: "ps-btn" + (isMe ? "" : " ok") }, h("i", { class: "fas fa-" + (isMe ? "user-xmark" : "user-check") }), isMe ? " Not me" : " This is me");
  meBtn.onclick = () => {
    X.setMe(isMe ? null : m.serial);
    o.close();
    openPerson(path);
  };
  const cmpBtn = h("button", { type: "button", class: "ps-btn" }, h("i", { class: "fas fa-code-compare" }), " Compare");
  cmpBtn.onclick = () => openCompare(path);
  const actions = [treeBtn, cmpBtn, ...featureOn("share") ? [shareBtn] : [], meBtn];
  if (X.canEditPerson(m)) {
    const file = h("input", { type: "file", accept: "image/*", multiple: true, hidden: true });
    const add = h("button", { type: "button", class: "ps-btn" }, h("i", { class: "fas fa-camera" }), " Add pictures");
    add.onclick = () => file.click();
    file.onchange = async () => {
      const files = [...file.files];
      if (!files.length) return;
      add.disabled = true;
      const ids = [];
      try {
        for (let i = 0; i < files.length; i++) {
          add.textContent = `Uploading ${i + 1} of ${files.length}…`;
          ids.push(await uploadPicture(files[i]));
        }
        const have = Array.isArray(m.photos) ? m.photos : [];
        m.photos = [.../* @__PURE__ */ new Set([...have, ...ids])];
        if (!m.image) m.image = ids[0];
        X.changed();
        o.close();
        openPerson(path);
      } catch (err) {
        add.disabled = false;
        add.textContent = err.message || "Upload failed";
      }
    };
    actions.push(add, file);
    const link = h("button", { type: "button", class: "ps-btn" }, h("i", { class: "fas fa-people-arrows" }), " Link a relative");
    link.onclick = () => {
      var _a2;
      o.close();
      (_a2 = window.openLinkModal) == null ? void 0 : _a2.call(window, path);
    };
    actions.push(link);
  }
  if (X.isReader() && featureOn("suggest")) {
    const sg = h("button", { type: "button", class: "ps-btn" }, h("i", { class: "fas fa-pen" }), " Suggest fix");
    sg.onclick = () => openSuggest(m);
    actions.push(sg);
  }
  const body2 = h(
    "div",
    { class: "ps" },
    h(
      "div",
      { class: "ps-head" },
      avatar,
      h(
        "div",
        { class: "ps-id" },
        h("h2", {}, m.name || "Unnamed"),
        m.alternateName ? h("small", {}, "(" + m.alternateName + ")") : null,
        h("div", { class: "ps-tags" }, ...tags)
      )
    ),
    h("div", { class: "ps-actions" }, ...actions),
    facts.length ? h("div", { class: "ps-facts" }, ...facts) : null,
    relBox.children.length ? h("section", { class: "ps-section" }, h("h3", {}, "Family"), relBox) : null,
    lineageSection(path),
    storyBox,
    notesBox,
    grid,
    loginSection(m)
  );
  const o = overlay("Profile", body2);
  o.box.classList.add("ps-overlay");
  hydratePictures(body2);
  window.__personPath = path;
  return o;
}
function loginSection(m) {
  if (!canManage() || m.serial == null) return null;
  const box2 = h("section", { class: "ps-section", hidden: true });
  const msg = status();
  const show2 = (...kids) => box2.replaceChildren(h("h3", {}, "Login"), ...kids, msg);
  const draw2 = async () => {
    const users = await api(usersUrl());
    const mine = users.filter((u) => u.person === m.serial);
    const free = users.filter((u) => u.person == null && mayChange(u));
    const edit = (u) => show2(userForm(u, { person: m, done: draw2 }));
    const link = free.length ? selectRow("Link existing", null, [["", "None"], ...free.map((u) => [u.id, `${u.label} · ${ROLE_NAMES[u.role]}`])], "", async (id) => {
      if (!id) return;
      try {
        await api(usersUrl(id), "PATCH", { person: m.serial });
        await draw2();
      } catch (e) {
        say(msg, e.message);
      }
    }) : null;
    msg.textContent = "";
    show2(
      ...mine.map((u) => userRow(u, "", edit)),
      h("button", { type: "button", class: "auth-btn usr-add", onclick: () => edit(null) }, h("i", { class: "fas fa-plus" }), " Add login"),
      ...link ? [link] : []
    );
    box2.hidden = false;
  };
  draw2().catch(() => {
  });
  return box2;
}
const SUGGEST_LABELS = {
  name: "Name",
  alternateName: "Other name",
  dob: "Date of birth (YYYY-MM-DD)",
  dod: "Date of death (YYYY-MM-DD)",
  religion: "Religion",
  phone: "Phone",
  email: "Email",
  address: "Place / address",
  notes: "Notes",
  story: "Life story",
  other: "Something else"
};
function openSuggest(m) {
  const msg = status();
  const field2 = h("select", { class: "auth-input" }, ...Object.entries(SUGGEST_LABELS).map(([k, v]) => h("option", { value: k }, v)));
  const value2 = h("textarea", { class: "auth-input", rows: 4, maxlength: 3e3, placeholder: "What should it say?" });
  const note2 = h("input", { class: "auth-input", type: "text", maxlength: 300, placeholder: "Why? (optional)" });
  const from = h("input", { class: "auth-input", type: "text", maxlength: 60, placeholder: "Your name (optional)" });
  const form = h(
    "form",
    { class: "auth-form" },
    h("p", { class: "auth-hint" }, `You are suggesting a change for ${m.name || "this person"}. An admin will look at it before anything changes.`),
    field2,
    value2,
    note2,
    from,
    h("button", { class: "auth-btn", type: "submit" }, "Send suggestion"),
    msg
  );
  const o = overlay("Suggest fix", form, { leave: keeper(form) });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const res = await serverFetch(`/public/family/${encodeURIComponent(currentFamily())}/suggestions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ serial: m.serial, field: field2.value, value: value2.value, note: note2.value, from: from.value })
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || "server answered " + res.status);
      say(msg, out.message || "Thank you", false);
      setTimeout(o.close, 1600);
    } catch (err) {
      say(msg, err.message);
    }
  });
}
const canManage = () => {
  var _a2;
  return ["admin", "root"].includes((_a2 = getSession()) == null ? void 0 : _a2.role);
};
async function refreshInboxBadge() {
  var _a2;
  const btn = document.getElementById("acctBtn");
  if (!btn) return;
  (_a2 = btn.querySelector(".inbox-badge")) == null ? void 0 : _a2.remove();
  if (!canManage() || !currentFamily()) return;
  try {
    const list = await api(`/family/${encodeURIComponent(currentFamily())}/suggestions`);
    if (list.length) btn.append(h("span", { class: "inbox-badge", title: list.length + " waiting" }, String(list.length)));
  } catch (e) {
  }
}
const when = (t) => new Date(t).toLocaleString([], { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
function openManage() {
  if (!seesChanges()) return;
  const fam = encodeURIComponent(currentFamily());
  const msg = status();
  const list = h("div", { class: "mg-list" });
  const tabs = h("div", { class: "mg-tabs" });
  const body2 = h("div", { class: "auth-form acct" }, tabs, list, msg);
  const inbox = canManage();
  const o = overlay(inbox ? "Suggestions & history" : "History", body2);
  let tab = inbox ? "inbox" : "history";
  tabs.hidden = !inbox;
  const draw2 = async () => {
    tabs.replaceChildren(
      h("button", { type: "button", class: "mg-tab" + (tab === "inbox" ? " on" : ""), onclick: () => {
        tab = "inbox";
        draw2();
      } }, "Suggestions"),
      h("button", { type: "button", class: "mg-tab" + (tab === "history" ? " on" : ""), onclick: () => {
        tab = "history";
        draw2();
      } }, "History")
    );
    list.replaceChildren(h("p", { class: "auth-hint" }, "Loading…"));
    msg.textContent = "";
    try {
      if (tab === "inbox") {
        const items = await api(`/family/${fam}/suggestions`);
        if (!items.length) {
          list.replaceChildren(h("p", { class: "auth-hint" }, "No suggestions waiting."));
          return;
        }
        list.replaceChildren(...items.map((s) => {
          const act = async (what) => {
            try {
              const r = await api(`/family/${fam}/suggestions/${s.id}/${what}`, "POST", {});
              if (what === "approve" && r.applied) {
                say(msg, "Applied. Reloading…", false);
                setTimeout(() => reload(), 700);
              } else {
                say(msg, r.message, false);
                draw2();
                refreshInboxBadge();
              }
            } catch (err) {
              say(msg, err.message);
            }
          };
          return h(
            "div",
            { class: "mg-card" },
            h("div", { class: "mg-title" }, h("strong", {}, s.person || "#" + s.serial), h("span", { class: "mg-field" }, SUGGEST_LABELS[s.field] || (s.kind === "delete" ? "Delete" : "Unlink"))),
            h("p", { class: "mg-value" }, s.value),
            s.note ? h("small", {}, "Why: " + s.note) : null,
            h("small", {}, `${s.from || "Someone"} · ${when(s.at)}`),
            h(
              "div",
              { class: "mg-btns" },
              h("button", { type: "button", class: "ps-btn ok", onclick: () => act("approve") }, s.field === "other" ? "Done" : "Apply"),
              h("button", { type: "button", class: "ps-btn", onclick: () => act("reject") }, "Dismiss")
            )
          );
        }));
      } else {
        const items = await api(`/family/${fam}/history`);
        if (!items.length) {
          list.replaceChildren(h("p", { class: "auth-hint" }, "Nothing saved yet. Each save keeps the version before it."));
          return;
        }
        list.replaceChildren(...items.map((v) => {
          var _a2;
          return h(
            "div",
            { class: "mg-card" },
            h("div", { class: "mg-title" }, h("strong", {}, when(v.at)), h("span", { class: "mg-field" }, pluralize(v.members, "person") + " in this version")),
            // an older server sends only the one-line summary
            ((_a2 = v.changes) == null ? void 0 : _a2.length) ? h("ul", { class: "mg-changes" }, v.changes.map(changeRow)) : h("p", { class: "mg-value" }, v.summary),
            h("small", {}, "Changed by " + v.by + (v.role ? " (" + v.role + ")" : "")),
            !inbox ? null : h(
              "div",
              { class: "mg-btns" },
              h("button", { type: "button", class: "ps-btn", onclick: async (e) => {
                const b = e.currentTarget;
                if (b.dataset.sure !== "1") {
                  b.dataset.sure = "1";
                  b.textContent = "Tap again to restore";
                  setTimeout(() => {
                    b.dataset.sure = "";
                    b.textContent = "Restore this version";
                  }, 3e3);
                  return;
                }
                try {
                  await api(`/family/${fam}/history/${v.id}/restore`, "POST", {});
                  say(msg, "Restored. Reloading…", false);
                  setTimeout(() => reload(), 700);
                } catch (err) {
                  say(msg, err.message);
                }
              } }, "Restore this version")
            )
          );
        }));
      }
    } catch (err) {
      list.replaceChildren();
      say(msg, err.message);
    }
  };
  draw2();
  return o;
}
const valueText = (v) => v === void 0 || v === null || v === "" ? "Empty" : typeof v === "object" ? Object.values(v).join(", ") : String(v);
const CHANGE_LABELS = { gender: "Gender", status: "Status", maritalStatus: "Marital status", anniversary: "Anniversary", dob: "Born", dod: "Died", image: "Picture", photos: "Pictures", links: "Links", coParent: "Other parent", familyName: "Family name", tagline: "Tagline", settings: "Settings", mark: "Privacy" };
function changeRow(c) {
  const label = c.field ? CHANGE_LABELS[c.field] || SUGGEST_LABELS[c.field] || c.field : c.what;
  return h("li", {}, h("strong", {}, c.name), ` · ${label}`, "from" in c ? `: ${valueText(c.from)} → ${valueText(c.to)}` : "");
}
function openConflicts({ list, resolve }) {
  const box2 = h("div", { class: "mg-list" });
  const o = overlay("Choose version", h("div", { class: "auth-form acct" }, box2));
  const typed = (op) => op.op === "add" ? op.person.name : op.set ? Object.entries(op.set).map(([k, v]) => `${k}: ${valueText(v)}`).join("\n") : op.op === "doc" || op.op === "event" ? valueText(op.value) : op.op;
  const draw2 = () => {
    const items = list();
    if (!items.length) {
      o.close();
      return;
    }
    box2.replaceChildren(...items.map((c) => {
      var _a2;
      const act = (mine2) => {
        resolve(c.cid, mine2);
        draw2();
      };
      const btn = (label, fn, ok) => h("button", { type: "button", class: "ps-btn" + (ok ? " ok" : ""), onclick: fn }, label);
      const op = c.op || {};
      const mineValue = op.op === "edit" ? (_a2 = op.set) == null ? void 0 : _a2[c.field] : op.value;
      const mine = c.kind === "field" ? valueText(mineValue) : c.kind === "changed" ? "Delete" : (c.ops || [op]).map(typed).join("\n");
      const field2 = (c.field || "").split(".").pop();
      const about = c.kind === "field" ? field2 : c.kind === "changed" ? "changed meanwhile" : c.kind === "gone" ? "was deleted" : c.reason;
      return h(
        "div",
        { class: "mg-card" },
        h("div", { class: "mg-title" }, h("strong", {}, c.name || field2 || "Not saved"), h("span", { class: "mg-field" }, about)),
        h("p", { class: "mg-value" }, "Yours: " + mine),
        c.kind === "field" ? h("p", { class: "mg-value" }, "Theirs: " + valueText(c.theirs)) : null,
        h("div", { class: "mg-btns" }, ...c.kind === "field" ? [btn("Keep mine", () => act(true), true), btn("Keep theirs", () => act(false))] : c.kind === "changed" ? [btn("Delete", () => act(true)), btn("Keep", () => act(false), true)] : [btn("Copy", () => {
          var _a3;
          return (_a3 = navigator.clipboard) == null ? void 0 : _a3.writeText(mine);
        }, true), btn("Discard", () => act(false))])
      );
    }));
  };
  draw2();
}
let overviewTab = "upcoming";
let timelineKind = "all";
const seesChanges = () => {
  var _a2;
  return ["writer", "admin", "root"].includes((_a2 = getSession()) == null ? void 0 : _a2.role);
};
function renderOverview() {
  var _a2;
  const el = document.getElementById("overviewContent");
  if (!el || !X) return;
  const tabs = [["upcoming", "calendar-day", "Upcoming"], ["events", "champagne-glasses", "Events"], ["stats", "chart-column", "Stats"], ["timeline", "timeline", "Timeline"], ["news", "bell", "New"]].filter(([k]) => featureOn(k) && (k !== "news" || seesChanges()));
  if (!tabs.some((t) => t[0] === overviewTab)) overviewTab = ((_a2 = tabs[0]) == null ? void 0 : _a2[0]) || "upcoming";
  el.replaceChildren(
    h("div", { class: "ov-tabs", role: "tablist" }, ...tabs.map(([k, ic, label]) => h("button", {
      type: "button",
      role: "tab",
      title: label,
      class: "ov-tab" + (overviewTab === k ? " on" : ""),
      "aria-selected": overviewTab === k ? "true" : "false",
      onclick: () => {
        overviewTab = k;
        renderOverview();
      }
    }, h("i", { class: "fas fa-" + ic }), h("span", { class: "ov-tab-l" }, " " + label)))),
    overviewTab === "upcoming" ? upcomingPane() : overviewTab === "events" ? eventsPane() : overviewTab === "stats" ? statsPane() : overviewTab === "news" ? newsPane() : timelinePane()
  );
  el.onclick = (e) => {
    const row = e.target.closest("[data-open]");
    if (row && row.dataset.open) openPerson(row.dataset.open);
    const place2 = e.target.closest("[data-place]");
    if (place2) searchFor(place2.dataset.place);
    const stat = e.target.closest("[data-filter]");
    if (stat) X.filterBy(stat.dataset.filter, stat.dataset.value);
  };
}
const personRow = (cls, path, ...kids) => h("button", { type: "button", class: cls, "data-open": path }, ...kids);
function upcomingItems() {
  const today = startOfToday();
  const items = [];
  for (const m of X.members()) {
    const p = X.person(m.path);
    if (!p) continue;
    const b = parseDate(p.dob);
    if (b && !isGone(p)) {
      const at2 = nextOccurrence(b, today);
      if (at2) items.push({ at: at2, days: daysBetween(today, at2), icon: "cake-candles", title: p.name || "Unnamed", sub: `turns ${at2.getFullYear() - b.y}`, path: m.path });
    }
    const d = parseDate(p.dod);
    if (d) {
      const at2 = nextOccurrence(d, today), n = at2 && at2.getFullYear() - d.y;
      if (n > 0) items.push({ at: at2, days: daysBetween(today, at2), icon: "dove", title: p.name || "Unnamed", sub: `${ordinal(n)} death anniversary`, path: m.path });
    }
    const a = parseDate(p.anniversary);
    if (a && !isGone(p)) {
      const owner2 = m.ownerName;
      const at2 = nextOccurrence(a, today);
      if (at2) items.push({ at: at2, days: daysBetween(today, at2), icon: "ring", title: owner2 ? `${p.name || "Unnamed"} & ${owner2}` : p.name || "Unnamed", sub: `${ordinal(at2.getFullYear() - a.y)} anniversary`, path: m.path });
    }
  }
  for (const ev of featureOn("events") ? getEvents() : []) {
    const d = parseDate(ev.date);
    if (!d) continue;
    const at2 = new Date(d.y, d.m - 1, d.d);
    const days = daysBetween(today, at2);
    if (days >= 0) items.push({ at: at2, days, icon: "champagne-glasses", title: ev.title, sub: [ev.time, ev.place].filter(Boolean).join(" · ") || "Family event", path: null, event: true });
  }
  return items.sort((x, y) => x.days - y.days);
}
function renderSoon() {
  const chip2 = document.getElementById("soonChip");
  if (!chip2 || !X) return;
  const soon2 = upcomingItems().filter((i) => i.days <= 7);
  const today = soon2.filter((i) => i.days === 0).length;
  chip2.hidden = !soon2.length;
  chip2.replaceChildren(h("i", { class: "fas fa-calendar-day", "aria-hidden": "true" }), ` ${today ? "Today" : "This week"}: ${today || soon2.length}`);
  chip2.onclick = () => {
    overviewTab = "upcoming";
    X.setView("overview");
  };
}
function upcomingPane() {
  startOfToday();
  const items = upcomingItems();
  const shown2 = items.filter((i) => i.days <= 90);
  if (!shown2.length)
    return h(
      "div",
      { class: "ov-empty" },
      h("i", { class: "fas fa-calendar-day" }),
      h("strong", {}, "Nothing in the next 90 days"),
      h("span", {}, items.length ? `The next one is ${items[0].title}, ${items[0].sub}, on ${items[0].at.getDate()} ${MONTHS[items[0].at.getMonth()]}.` : "Add dates of birth (and wedding anniversaries) to people to see them here.")
    );
  const groups = [["Today", (i) => i.days === 0], ["This week", (i) => i.days > 0 && i.days <= 7], ["This month", (i) => i.days > 7 && i.days <= 31], ["Later", (i) => i.days > 31]];
  const out = h("div", { class: "ov-pane" });
  for (const [label, test] of groups) {
    const g = shown2.filter(test);
    if (!g.length) continue;
    out.append(
      h("h3", { class: "ov-h" }, label),
      ...g.map((i) => personRow(
        "ov-row",
        i.path || "",
        h("span", { class: "ov-date" }, h("b", {}, String(i.at.getDate())), h("small", {}, MONTHS[i.at.getMonth()])),
        h("span", { class: "ov-main" }, h("strong", {}, i.title), h("small", {}, h("i", { class: "fas fa-" + i.icon }), " ", i.sub)),
        h("span", { class: "ov-when" }, i.days === 0 ? "Today" : i.days === 1 ? "Tomorrow" : `in ${i.days} days`)
      ))
    );
  }
  return out;
}
function statsPane() {
  const ms = X.members();
  const rows = ms.map((m) => ({ m, p: X.person(m.path) })).filter((r) => r.p);
  const total = rows.length;
  if (!total) return h("div", { class: "ov-empty" }, h("strong", {}, "No people yet"));
  const gone = rows.filter((r) => isGone(r.p));
  const alive = total - gone.length;
  const byGen = /* @__PURE__ */ new Map();
  rows.forEach((r) => byGen.set(r.m.generation, (byGen.get(r.m.generation) || 0) + 1));
  const gens = [...byGen.entries()].sort((a, b) => a[0] - b[0]);
  const maxGen = Math.max(...gens.map((g) => g[1]));
  const withAge = rows.map((r) => ({ ...r, age: X.ageOf(r.p) })).filter((r) => r.age != null);
  const livingAged = withAge.filter((r) => !isGone(r.p)).sort((a, b) => b.age - a.age);
  const lifespans = withAge.filter((r) => isGone(r.p) && parseDate(r.p.dob) && parseDate(r.p.dod));
  const longest = [...lifespans].sort((a, b) => b.age - a.age)[0];
  const avgLife = lifespans.length ? Math.round(lifespans.reduce((s, r) => s + r.age, 0) / lifespans.length) : null;
  const parents = rows.filter((r) => r.m.childrenCount > 0);
  const avgKids = parents.length ? (parents.reduce((s, r) => s + r.m.childrenCount, 0) / parents.length).toFixed(1) : null;
  const nameCount = /* @__PURE__ */ new Map();
  rows.forEach((r) => {
    const n = firstWord(r.p.name).toLowerCase();
    if (n.length > 1) nameCount.set(n, (nameCount.get(n) || 0) + 1);
  });
  const topNames = [...nameCount.entries()].filter((e) => e[1] > 1).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const relCount = /* @__PURE__ */ new Map();
  rows.forEach((r) => {
    const k = (r.p.religion || "").trim();
    if (k) relCount.set(k, (relCount.get(k) || 0) + 1);
  });
  const rels = [...relCount.entries()].sort((a, b) => b[1] - a[1]);
  const placeCount = /* @__PURE__ */ new Map();
  rows.filter((r) => !isGone(r.p)).forEach((r) => {
    const k = placeOf(r.p.address);
    if (k) placeCount.set(k, (placeCount.get(k) || 0) + 1);
  });
  const places = [...placeCount.entries()].sort((a, b) => b[1] - a[1]);
  const withPhotos = rows.filter((r) => r.p.image || Array.isArray(r.p.photos) && r.p.photos.length).length;
  const withStory = rows.filter((r) => String(r.p.story || "").trim()).length;
  const filterCard = (title, field2, type, values) => {
    const counts = values.map((v) => [v, rows.filter((r) => r.m[field2] === v).length]).filter(([, n]) => n);
    const max = Math.max(1, ...counts.map(([, n]) => n));
    return counts.length ? h("section", { class: "ov-card" }, h("h3", {}, title), ...counts.map(([v, n]) => h(
      "button",
      { type: "button", class: "ov-bar ov-bar-btn", "data-filter": type, "data-value": v, title: "Show people" },
      h("span", { class: "ov-bar-l" }, v),
      h("span", { class: "ov-bar-t" }, h("span", { class: "ov-bar-f " + v.toLowerCase(), style: `width:${Math.max(4, n / max * 100)}%` })),
      h("span", { class: "ov-bar-n" }, String(n))
    ))) : null;
  };
  const tile = (icon2, value2, label, path) => (path ? personRow : (c, p, ...k) => h("div", { class: c }, ...k))(
    "ov-tile",
    path,
    h("i", { class: "fas fa-" + icon2 }),
    h("b", {}, String(value2)),
    h("small", {}, label)
  );
  const bar2 = (label, n, max, suffix = "") => h(
    "div",
    { class: "ov-bar" },
    h("span", { class: "ov-bar-l" }, label),
    h("span", { class: "ov-bar-t" }, h("span", { class: "ov-bar-f", style: `width:${Math.max(4, n / max * 100)}%` })),
    h("span", { class: "ov-bar-n" }, n + suffix)
  );
  return h(
    "div",
    { class: "ov-pane" },
    h(
      "div",
      { class: "ov-tiles" },
      tile("users", total, "people"),
      tile("layer-group", gens.length, "generations"),
      tile("seedling", alive, "living"),
      tile("dove", gone.length, "passed away"),
      avgKids ? tile("baby", avgKids, "children per parent") : null,
      avgLife != null ? tile("hourglass-half", avgLife, "average lifespan (years)") : null,
      tile("images", withPhotos, "with pictures"),
      tile("book-open", withStory, "with a life story")
    ),
    livingAged.length ? h(
      "section",
      { class: "ov-card" },
      h("h3", {}, "Eldest and youngest living"),
      personRow("ov-row", livingAged[0].m.path, h("span", { class: "ov-ico" }, h("i", { class: "fas fa-crown" })), h("span", { class: "ov-main" }, h("strong", {}, livingAged[0].p.name || "Unnamed"), h("small", {}, `Eldest living, ${livingAged[0].age}`))),
      livingAged.length > 1 ? personRow("ov-row", livingAged[livingAged.length - 1].m.path, h("span", { class: "ov-ico" }, h("i", { class: "fas fa-baby" })), h("span", { class: "ov-main" }, h("strong", {}, livingAged[livingAged.length - 1].p.name || "Unnamed"), h("small", {}, `Youngest, ${livingAged[livingAged.length - 1].age}`))) : null,
      longest ? personRow("ov-row", longest.m.path, h("span", { class: "ov-ico" }, h("i", { class: "fas fa-hourglass-end" })), h("span", { class: "ov-main" }, h("strong", {}, longest.p.name || "Unnamed"), h("small", {}, `Longest life, ${longest.age} years`))) : null
    ) : null,
    filterCard("Gender", "gender", "gender", ["Male", "Female"]),
    filterCard("Marital status", "maritalStatus", "marital", ["Married", "Single", "Widowed", "Divorced", "Separated"]),
    h("section", { class: "ov-card" }, h("h3", {}, "People per generation"), ...gens.map(([g, n]) => bar2("Gen " + g, n, maxGen))),
    rels.length ? h("section", { class: "ov-card" }, h("h3", {}, "Religion"), ...rels.slice(0, 6).map(([k, n]) => bar2(k, n, rels[0][1]))) : null,
    places.length ? h("section", { class: "ov-card" }, h("h3", {}, "Where the family lives"), ...places.slice(0, 8).map(([k, n]) => h(
      "button",
      { type: "button", class: "ov-bar ov-bar-btn", "data-place": k, title: "Show people" },
      h("span", { class: "ov-bar-l" }, k),
      h("span", { class: "ov-bar-t" }, h("span", { class: "ov-bar-f", style: `width:${Math.max(4, n / places[0][1] * 100)}%` })),
      h("span", { class: "ov-bar-n" }, String(n))
    ))) : null,
    topNames.length ? h("section", { class: "ov-card" }, h("h3", {}, "Most common first names"), ...topNames.map(([k, n]) => bar2(k.charAt(0).toUpperCase() + k.slice(1), n, topNames[0][1]))) : null
  );
}
function timelinePane() {
  const ev = [];
  for (const m of X.members()) {
    const p = X.person(m.path);
    if (!p) continue;
    const b = parseDate(p.dob), d = parseDate(p.dod), a = parseDate(p.anniversary);
    if (b) ev.push({ k: "birth", t: Date.UTC(b.y, b.m - 1, b.d), date: b, icon: "cake-candles", text: `${p.name || "Unnamed"} was born`, path: m.path });
    if (d) ev.push({ k: "death", t: Date.UTC(d.y, d.m - 1, d.d), date: d, icon: "dove", text: `${p.name || "Unnamed"} passed away${b ? `, aged ${X.ageOf(p)}` : ""}`, path: m.path });
    if (a) ev.push({ k: "marriage", t: Date.UTC(a.y, a.m - 1, a.d), date: a, icon: "ring", text: m.ownerName ? `${m.ownerName} and ${p.name || "Unnamed"} married` : `${p.name || "Unnamed"} married`, path: m.path });
  }
  const kinds = [["all", "All"], ["birth", "Births"], ["death", "Deaths"], ["marriage", "Marriages"]];
  const chips = h("div", { class: "ov-chips" }, ...kinds.map(([k, l]) => h("button", { type: "button", class: "ov-chip" + (timelineKind === k ? " on" : ""), onclick: () => {
    timelineKind = k;
    renderOverview();
  } }, l)));
  const list = ev.filter((e) => timelineKind === "all" || e.k === timelineKind).sort((a, b) => a.t - b.t);
  if (!list.length) return h("div", { class: "ov-pane" }, chips, h("div", { class: "ov-empty" }, h("i", { class: "fas fa-timeline" }), h("strong", {}, "No dated events")));
  const out = h("div", { class: "ov-pane" }, chips);
  let decade = null;
  const MAX = 600;
  list.slice(0, MAX).forEach((e) => {
    const dec = Math.floor(e.date.y / 10) * 10;
    if (dec !== decade) {
      decade = dec;
      out.append(h("h3", { class: "ov-h ov-decade" }, `${dec}s`));
    }
    out.append(personRow(
      "ov-row tl " + e.k,
      e.path,
      h("span", { class: "ov-ico" }, h("i", { class: "fas fa-" + e.icon })),
      h("span", { class: "ov-main" }, h("strong", {}, e.text), h("small", {}, fmt(e.date)))
    ));
  });
  if (list.length > MAX) out.append(h("p", { class: "auth-hint" }, `Showing the first ${MAX} of ${list.length} events. Use the filters to narrow it down.`));
  return out;
}
function placeOf(addr) {
  const parts2 = String(addr || "").split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
  if (!parts2.length) return "";
  return parts2.length === 1 ? parts2[0] : parts2[parts2.length - 2];
}
function searchFor(text2) {
  var _a2;
  if (!featureOn("search")) return;
  const panel = document.getElementById("filterPanel");
  if (panel == null ? void 0 : panel.hidden) (_a2 = document.getElementById("searchToggleBtn")) == null ? void 0 : _a2.click();
  const input = document.getElementById("searchInput");
  if (!input) return;
  input.value = text2;
  input.dispatchEvent(new Event("input"));
  panel == null ? void 0 : panel.scrollIntoView({ behavior: "smooth", block: "start" });
}
const getEvents = () => X && X.doc() && Array.isArray(X.doc().events) ? X.doc().events : [];
const canEditEvents = () => {
  var _a2;
  return ["admin", "root"].includes((_a2 = getSession()) == null ? void 0 : _a2.role);
};
function eventsPane() {
  const today = startOfToday();
  const list = getEvents().map((ev) => ({ ev, d: parseDate(ev.date) })).filter((x) => x.d).map((x) => ({ ...x, at: new Date(x.d.y, x.d.m - 1, x.d.d) }));
  const coming = list.filter((x) => x.at >= today).sort((a, b) => a.at - b.at);
  const past = list.filter((x) => x.at < today).sort((a, b) => b.at - a.at).slice(0, 12);
  const card2 = ({ ev, at: at2 }) => {
    const days = daysBetween(today, at2);
    return h(
      "div",
      { class: "ov-event" },
      h("span", { class: "ov-date" }, h("b", {}, String(at2.getDate())), h("small", {}, MONTHS[at2.getMonth()] + " " + String(at2.getFullYear()).slice(2))),
      h(
        "div",
        { class: "ov-main" },
        h("strong", {}, ev.title),
        h("small", {}, [ev.time, ev.place].filter(Boolean).join(" · ") || " "),
        ev.notes ? h("p", { class: "ov-note" }, ev.notes) : null,
        ev.going ? h("small", { class: "ov-going" }, h("i", { class: "fas fa-user-check" }), " Coming: " + ev.going) : null
      ),
      h(
        "div",
        { class: "ov-side" },
        h("span", { class: "ov-when" }, days === 0 ? "Today" : days === 1 ? "Tomorrow" : days > 0 ? `in ${days} days` : ""),
        canEditEvents() ? h(
          "span",
          { class: "ov-edit" },
          h("button", { type: "button", class: "acct-icon-btn", "aria-label": "Edit event", onclick: () => openEventForm(ev) }, h("i", { class: "fas fa-pen" })),
          h("button", { type: "button", class: "acct-icon-btn", "aria-label": "Delete event", onclick: (e) => {
            const b = e.currentTarget;
            if (b.dataset.sure !== "1") {
              b.dataset.sure = "1";
              b.classList.add("sure");
              setTimeout(() => {
                b.dataset.sure = "";
                b.classList.remove("sure");
              }, 2500);
              return;
            }
            X.doc().events = getEvents().filter((x) => x.id !== ev.id);
            X.save();
            renderOverview();
          } }, h("i", { class: "fas fa-trash" }))
        ) : null
      )
    );
  };
  return h(
    "div",
    { class: "ov-pane" },
    canEditEvents() ? h("button", { type: "button", class: "ps-btn ok ov-add", onclick: () => openEventForm(null) }, h("i", { class: "fas fa-plus" }), " Add an event") : null,
    coming.length ? h("h3", { class: "ov-h" }, "Coming up") : null,
    ...coming.map(card2),
    past.length ? h("h3", { class: "ov-h" }, "Earlier") : null,
    ...past.map(card2),
    !coming.length && !past.length ? h("div", { class: "ov-empty" }, h("i", { class: "fas fa-champagne-glasses" }), h("strong", {}, "No events yet")) : null
  );
}
function openEventForm(ev) {
  const msg = status();
  const f = (props) => h("input", { class: "auth-input", ...props });
  const title = f({ type: "text", placeholder: "Event, e.g. Eid milan", maxlength: 80, required: true, value: (ev == null ? void 0 : ev.title) || "" });
  const date = f({ type: "date", required: true, value: (ev == null ? void 0 : ev.date) || "" });
  const time = f({ type: "time", value: (ev == null ? void 0 : ev.time) || "" });
  const place2 = f({ type: "text", placeholder: "Place", maxlength: 120, value: (ev == null ? void 0 : ev.place) || "" });
  const notes = h("textarea", { class: "auth-input", rows: 3, maxlength: 500, placeholder: "Notes" });
  notes.value = (ev == null ? void 0 : ev.notes) || "";
  const going = f({ type: "text", placeholder: "Who is coming (names, comma separated)", maxlength: 300, value: (ev == null ? void 0 : ev.going) || "" });
  const form = h(
    "form",
    { class: "auth-form" },
    title,
    h("div", { class: "ov-two" }, date, time),
    place2,
    notes,
    going,
    h("button", { class: "auth-btn", type: "submit" }, ev ? "Save event" : "Add event"),
    msg
  );
  const o = overlay(ev ? "Edit event" : "New event", form, { leave: keeper(form) });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const rec = { id: (ev == null ? void 0 : ev.id) || Math.random().toString(36).slice(2, 10), title: title.value.trim(), date: date.value, time: time.value, place: place2.value.trim(), notes: notes.value.trim(), going: going.value.trim() };
    if (!rec.title || !rec.date) {
      say(msg, "A title and a date are needed");
      return;
    }
    const doc = X.doc();
    const rest = getEvents().filter((x) => x.id !== rec.id);
    doc.events = [...rest, rec];
    X.save();
    o.close();
    renderOverview();
  });
}
const VIEW_CHOICES = [["tree", "Tree"], ["diagram", "Chart"], ["relations", "Connections"], ["columns", "Browse"], ["list", "Directory"], ["overview", "Overview"]];
const viewChoices = () => VIEW_CHOICES.filter(([v]) => featureOn(VIEW_FEATURES[v]));
const DATE_CHOICES = [["dmy", "5 Jan 2001"], ["mdy", "Jan 5, 2001"], ["ymd", "2001-01-05"], ["num", "05/01/2001"], ["long", "5 January 2001"]];
function segRow(title, hint, opts, current, onPick) {
  const box2 = h("div", { class: "seg disp-seg" });
  const draw2 = (cur) => box2.replaceChildren(...opts.map(([v, label, icon2]) => h(
    "button",
    { type: "button", class: "seg-option" + (cur === v ? " on" : ""), onclick: () => {
      onPick(v);
      draw2(v);
    } },
    h("span", {}, icon2 ? h("i", { class: "fas fa-" + icon2 }) : null, icon2 ? " " : "", label)
  )));
  draw2(current);
  return h("div", { class: "form-group set-row" }, h("span", { class: "form-label" }, title), null, box2);
}
function selectRow(title, hint, opts, current, onPick) {
  const sel = h("select", { class: "auth-input" }, ...opts.map(([v, label]) => h("option", { value: v }, label)));
  sel.value = current;
  sel.onchange = () => onPick(sel.value);
  return h("div", { class: "form-group set-row" }, h("span", { class: "form-label" }, title), hint ? h("small", { class: "set-hint" }, hint) : null, sel);
}
function switchRow(title, hint, on2, onChange) {
  const b = h(
    "button",
    { type: "button", class: "set-switch" + (on2 ? " on" : ""), role: "switch", "aria-checked": String(!!on2) },
    h("span", { class: "set-switch-text" }, h("strong", {}, title), hint ? h("small", {}, hint) : null),
    h("span", { class: "set-knob" })
  );
  b.onclick = () => {
    on2 = !on2;
    b.classList.toggle("on", on2);
    b.setAttribute("aria-checked", String(on2));
    onChange(on2);
  };
  return b;
}
function sureButton(icon2, label, fn) {
  const b = h("button", { type: "button", class: "ps-btn" });
  const idle = () => {
    b.dataset.sure = "";
    b.replaceChildren(h("i", { class: "fas fa-" + icon2 }), " " + label);
  };
  idle();
  b.onclick = () => {
    if (b.dataset.sure === "1") return fn();
    b.dataset.sure = "1";
    b.textContent = "Tap again";
    setTimeout(idle, 3e3);
  };
  return b;
}
const group = (title, ...rows) => h("section", { class: "set-group" }, h("h3", {}, title), ...rows);
const switches = (...rows) => h("div", { class: "set-grid" }, ...rows);
const field = (label, control) => h("div", { class: "form-group set-row" }, h("span", { class: "form-label" }, label), control);
const canFamilySettings = () => {
  var _a2;
  return ["admin", "root"].includes((_a2 = getSession()) == null ? void 0 : _a2.role);
};
const ROLE_NAMES = { viewer: "Viewer", writer: "Writer", admin: "Admin" };
const usersUrl = (uid) => `/family/${encodeURIComponent(currentFamily())}/users` + (uid ? "/" + uid : "");
const isRoot = () => {
  var _a2;
  return ((_a2 = getSession()) == null ? void 0 : _a2.role) === "root";
};
const mayChange = (u) => u.role !== "admin" || isRoot();
function userRow(u, where, onEdit) {
  return h(
    "div",
    { class: "usr-row" + (u.disabled ? " off" : "") },
    h("span", { class: "usr-avatar" }, (u.label || "?").charAt(0).toUpperCase()),
    h("span", { class: "usr-name" }, h("strong", {}, u.label), h("small", {}, where)),
    h("span", { class: "usr-chip " + u.role }, ROLE_NAMES[u.role]),
    u.disabled ? h("span", { class: "usr-chip off" }, "Off") : null,
    h("button", { type: "button", class: "ps-btn usr-edit", "aria-label": "Invite", title: "Invite", onclick: (e) => shareUrl(inviteLink(u.label), "Family tree invite", e.currentTarget) }, h("i", { class: "fas fa-link" })),
    mayChange(u) ? h("button", { type: "button", class: "ps-btn usr-edit", "aria-label": "Edit", onclick: () => onEdit(u) }, h("i", { class: "fas fa-pen" })) : null
  );
}
function userForm(u, { person, done: done2 }) {
  const linked = u ? u.person : person == null ? void 0 : person.serial;
  const d = { role: (u == null ? void 0 : u.role) || "viewer", person: linked != null ? String(linked) : "", disabled: !!(u == null ? void 0 : u.disabled) };
  const roles = (isRoot() ? ["viewer", "writer", "admin"] : ["viewer", "writer"]).map((r) => [r, ROLE_NAMES[r]]);
  const people = [["", "None"], ...(X ? X.members() : []).map((m) => [String(m.serial), `${m.name || "Unnamed"} #${m.serial}`])];
  const name = h("input", { class: "auth-input", type: "text", maxlength: 40, autocomplete: "off", value: u ? u.label : String((person == null ? void 0 : person.name) || "").slice(0, 40) });
  const pin = h("input", { type: "text", inputmode: "numeric", maxlength: 12, autocomplete: "off", class: "auth-input usr-pin", placeholder: u ? "Leave empty" : "4-12 digits" });
  const save2 = h("button", { type: "button", class: "auth-btn" }, "Save");
  const err = status();
  save2.onclick = async () => {
    const body2 = { label: name.value.trim(), role: d.role, person: d.person ? Number(d.person) : null };
    if (pin.value) body2.pin = pin.value;
    if (!u && !pin.value) {
      say(err, "PIN needed", true);
      return;
    }
    if (u) body2.disabled = d.disabled;
    try {
      await api(usersUrl(u == null ? void 0 : u.id), u ? "PATCH" : "POST", body2);
      await done2();
    } catch (e) {
      say(err, e.message, true);
    }
  };
  const cancel = h("button", { type: "button", class: "ps-btn", onclick: () => done2() }, "Cancel");
  const del = u ? sureButton("trash", "Delete", async () => {
    try {
      await api(usersUrl(u.id), "DELETE");
      await done2();
    } catch (e) {
      say(err, e.message, true);
    }
  }) : null;
  return h("div", {}, group(
    u ? "Edit user" : "Add user",
    field("Name", name),
    field(u ? "New PIN" : "PIN", pin),
    selectRow("Role", null, roles, d.role, (v) => {
      d.role = v;
    }),
    selectRow("Person", null, people, d.person, (v) => {
      d.person = v;
    }),
    ...u ? [switchRow("Disabled", null, d.disabled, (on2) => {
      d.disabled = on2;
    })] : [],
    h("div", { class: "ps-actions set-actions" }, save2, cancel, del)
  ), err);
}
function openSettings(startTab = "local") {
  const body2 = h("div", { class: "auth-form set-sheet" });
  const o = overlay("Settings", body2);
  o.box.classList.add("set-overlay");
  const tabs = h("div", { class: "mg-tabs" });
  const pane = h("div", { class: "set-pane" });
  body2.append(tabs, pane);
  const save2 = (key, value2) => {
    var _a2;
    const l = readLocal();
    l[key] = value2;
    writeLocal(l);
    applySettings();
    (_a2 = X == null ? void 0 : X.refreshSettings) == null ? void 0 : _a2.call(X);
  };
  const localPane = () => {
    var _a2;
    const l = { ...LOCAL_DEFAULTS, ...readLocal() };
    familySettings();
    const members = X ? X.members() : [];
    const me = X == null ? void 0 : X.me();
    const pickMe = X ? selectRow("You are", null, [["", "Nobody"], ...members.map((m) => [String(m.serial), `${m.name || "Unnamed"} #${m.serial}`])], me ? String(((_a2 = X.person(me.path)) == null ? void 0 : _a2.serial) ?? "") : "", (v) => X.setMe(v ? Number(v) : null)) : null;
    const clearCopy = sureButton("broom", "Clear saved copy", () => {
      try {
        Object.keys(localStorage).filter((k) => k.startsWith("familyTree")).forEach((k) => localStorage.removeItem(k));
      } catch (err) {
      }
      reload();
    });
    const reset = sureButton("rotate-left", "Reset settings", () => {
      var _a3, _b2;
      writeLocal({});
      try {
        Object.keys(localStorage).filter((k) => /^(me|lastPerson|lastSeen):/.test(k)).forEach((k) => localStorage.removeItem(k));
      } catch (err) {
      }
      applySettings();
      (_a3 = X == null ? void 0 : X.setMe) == null ? void 0 : _a3.call(X, null);
      (_b2 = X == null ? void 0 : X.refreshSettings) == null ? void 0 : _b2.call(X);
      o.close();
      openSettings("local");
    });
    return h(
      "div",
      {},
      group(
        "Display",
        segRow("Theme", null, [["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]], l.theme, (v) => save2("theme", v)),
        segRow("Text size", null, [["normal", "Normal"], ["large", "Large"], ["xlarge", "XL"]], l.text, (v) => save2("text", v)),
        segRow("Relation words", null, [["default", "Default"], ["english", "English"], ["local", "Urdu"]], l.terms, (v) => save2("terms", v)),
        selectRow("Date format", null, [["default", "Default"], ...DATE_CHOICES], l.dateFormat, (v) => save2("dateFormat", v)),
        switches(
          switchRow("Compact cards", null, !!l.compact, (on2) => save2("compact", on2)),
          switchRow("Less motion", null, effective("motion") === "reduce", (on2) => save2("motion", on2 ? "reduce" : "normal"))
        )
      ),
      group(
        "Startup",
        selectRow("First view", null, [["default", "Default"], ["last", "Last used"], ...viewChoices()], l.startView, (v) => save2("startView", v)),
        segRow("Tree starts", null, [["default", "Default"], ["collapsed", "Closed"], ["expanded", "Open"]], l.startTree, (v) => save2("startTree", v)),
        segRow("Go to", null, [["default", "Last person"], ["root", "Top"]], l.startPerson, (v) => save2("startPerson", v))
      ),
      group("Cards show", switches(
        switchRow("Pictures", null, l.cardPics !== false, (on2) => save2("cardPics", on2)),
        switchRow("Contacts", null, l.cardContact !== false, (on2) => save2("cardContact", on2)),
        switchRow("Address", null, l.cardAddress !== false, (on2) => save2("cardAddress", on2)),
        switchRow("Notes", null, l.cardNotes !== false, (on2) => save2("cardNotes", on2)),
        switchRow("Serial number", null, l.cardSerial !== false, (on2) => save2("cardSerial", on2))
      )),
      group(
        "This device",
        pickMe,
        h("div", { class: "ps-actions set-actions" }, clearCopy, reset)
      )
    );
  };
  const familyPane = () => {
    var _a2;
    const doc = X == null ? void 0 : X.doc();
    if (!doc) return h("p", { class: "auth-hint" }, "The tree is still loading.");
    const s = familySettings(doc);
    const draft = { defaultView: s.defaultView, terms: s.terms, dateFormat: s.dateFormat, startTree: s.startTree, features: { ...s.features }, contacts: { ...s.contacts }, visitors: { ...s.visitors } };
    const name = h("input", { class: "auth-input", type: "text", maxlength: 80, value: doc.familyName || "" });
    const tagline = h("input", { class: "auth-input", type: "text", maxlength: 120, placeholder: "Discover your heritage, preserve your legacy", value: doc.tagline || "" });
    const msg = status();
    const saveBtn = h("button", { type: "button", class: "auth-btn" }, "Save");
    saveBtn.onclick = () => {
      var _a3;
      doc.familyName = name.value.trim() || doc.familyName || "Family Tree";
      if (tagline.value.trim()) doc.tagline = tagline.value.trim();
      else delete doc.tagline;
      doc.settings = draft;
      X.save();
      applySettings();
      (_a3 = X.refreshSettings) == null ? void 0 : _a3.call(X);
      renderOverview();
      say(msg, "Saved", false);
    };
    const visitor = (key, title) => switchRow(title, null, draft.visitors[key] !== false, (on2) => {
      draft.visitors[key] = on2;
    });
    const contact = (key, title) => switchRow(title, null, draft.contacts[key] !== false, (on2) => {
      draft.contacts[key] = on2;
    });
    return h(
      "div",
      {},
      group(
        "Name",
        field("Family name", name),
        field("Tagline", tagline)
      ),
      group(
        "New visitors",
        selectRow("First view", null, [["last", "Last used"], ...VIEW_CHOICES], draft.defaultView, (v) => {
          draft.defaultView = v;
        }),
        segRow("Relation words", null, [["english", "English"], ["local", "Urdu"]], draft.terms, (v) => {
          draft.terms = v;
        }),
        selectRow("Date format", null, DATE_CHOICES, draft.dateFormat, (v) => {
          draft.dateFormat = v;
        }),
        segRow("Tree starts", null, [["collapsed", "Closed"], ["expanded", "Open"]], draft.startTree, (v) => {
          draft.startTree = v;
        })
      ),
      group("Readers see", switches(
        contact("phone", "Phones"),
        contact("email", "Emails"),
        contact("address", "Addresses")
      )),
      group("Visitors see", switches(visitor("tree", "Tree"), visitor("photos", "Photos"))),
      saveBtn,
      msg,
      ((_a2 = getSession()) == null ? void 0 : _a2.role) === "root" ? group("Danger", sureButton("trash", "Delete tree", () => X.deleteTree().catch((e) => say(msg, e.message)))) : null
    );
  };
  const usersPane = () => {
    const wrap = h("div", {});
    const msg = status();
    const form = (u) => wrap.replaceChildren(userForm(u, { done: draw3 }));
    const draw3 = async () => {
      let list = [];
      try {
        list = await api(usersUrl());
      } catch (e) {
        wrap.replaceChildren(h("p", { class: "auth-hint" }, e.message));
        return;
      }
      const add = h("button", { type: "button", class: "auth-btn usr-add", onclick: () => form(null) }, h("i", { class: "fas fa-plus" }), " Add user");
      const personName = (n) => {
        var _a2;
        return n == null ? "" : ((_a2 = X == null ? void 0 : X.members().find((m) => m.serial === n)) == null ? void 0 : _a2.name) || "#" + n;
      };
      wrap.replaceChildren(
        group("Users", ...list.length ? list.map((u) => userRow(u, personName(u.person), form)) : [h("div", { class: "usr-empty" }, h("i", { class: "fas fa-users" }), h("span", {}, "No users"))]),
        add,
        msg
      );
    };
    draw3();
    return wrap;
  };
  const draw2 = (which) => {
    tab = which;
    tabs.replaceChildren(
      h("button", { type: "button", class: "mg-tab" + (tab === "local" ? " on" : ""), onclick: () => draw2("local") }, "Phone"),
      ...canFamilySettings() ? [h("button", { type: "button", class: "mg-tab" + (tab === "family" ? " on" : ""), onclick: () => draw2("family") }, "Family")] : [],
      ...canFamilySettings() && currentFamily() ? [h("button", { type: "button", class: "mg-tab" + (tab === "users" ? " on" : ""), onclick: () => draw2("users") }, "Users")] : []
    );
    tabs.hidden = tabs.children.length < 2;
    pane.replaceChildren(tab === "users" && canFamilySettings() ? usersPane() : tab === "family" && canFamilySettings() ? familyPane() : localPane());
  };
  let tab = tab0(startTab);
  draw2(tab);
  return o;
}
const tab0 = (t) => t === "family" && canFamilySettings() ? "family" : "local";
const BULK_HELP = `One person per line:  Name, M or F, birth date (optional)
Indent 2 spaces for children. Start a line with + for a spouse.

Ahmed, M, 1950-03-02
+ Sara, F, 1954-07-19
  Imran, M, 1978-01-10
  + Nida, F
    Zoya, F, 2005-05-05
  Rubina, F`;
function parseBulk(text2, targetGender) {
  const errors = [];
  const top = [];
  const lastAt = [];
  let count = 0;
  String(text2 || "").split(/\r?\n/).forEach((raw, idx) => {
    var _a2;
    if (!raw.trim()) return;
    const line = idx + 1;
    const lead = /^[ \t]*/.exec(raw)[0].replace(/\t/g, "  ").length;
    const depth2 = Math.floor(lead / 2);
    let body2 = raw.trim();
    const spouse = body2.startsWith("+");
    if (spouse) body2 = body2.slice(1).trim();
    const [nameRaw, genRaw, dobRaw] = body2.split(",").map((x) => x.trim());
    if (!nameRaw) {
      errors.push(`Line ${line}: no name`);
      return;
    }
    const g = String(genRaw || "").toLowerCase();
    let gender = g.startsWith("f") ? "Female" : g.startsWith("m") ? "Male" : "";
    if (dobRaw && !/^\d{4}-\d{2}-\d{2}$/.test(dobRaw)) {
      errors.push(`Line ${line}: birth date must look like 1950-03-02`);
      return;
    }
    if (dobRaw && !(((_a2 = (/* @__PURE__ */ new Date(dobRaw + "T00:00:00Z")).toJSON()) == null ? void 0 : _a2.startsWith(dobRaw)) && dobRaw <= (/* @__PURE__ */ new Date()).toLocaleDateString("en-CA"))) {
      errors.push(`Line ${line}: bad date`);
      return;
    }
    if (nameRaw.length > 100) {
      errors.push(`Line ${line}: long name`);
      return;
    }
    const node = { name: nameRaw, gender, maritalStatus: spouse ? "Married" : "Single", status: "alive", spouses: [], children: [] };
    if (dobRaw) node.dob = dobRaw;
    let owner2 = null;
    if (spouse) {
      owner2 = lastAt[depth2] || null;
      if (!owner2 && depth2 === 0) owner2 = { target: true, spouses: top, gender: targetGender, isTarget: true };
      if (!owner2) {
        errors.push(`Line ${line}: a + line must come right after the person it belongs to`);
        return;
      }
      if (!gender) gender = owner2.gender === "Female" ? "Male" : owner2.gender === "Male" ? "Female" : "Male";
      node.gender = gender;
      if (owner2.isTarget) top.push({ ...node, asSpouse: true });
      else {
        owner2.spouses.push(node);
        owner2.maritalStatus = "Married";
      }
    } else {
      if (!gender) {
        errors.push(`Line ${line}: write M or F after the name`);
        return;
      }
      node.gender = gender;
      if (depth2 === 0) top.push(node);
      else {
        const parent = lastAt[depth2 - 1];
        if (!parent) {
          errors.push(`Line ${line}: indented too far, there is no parent above it`);
          return;
        }
        parent.children.push(node);
      }
      lastAt[depth2] = node;
      lastAt.length = depth2 + 1;
    }
    count++;
  });
  return { people: top, count, errors };
}
function openBulkAdd() {
  var _a2;
  if (!["admin", "root"].includes((_a2 = getSession()) == null ? void 0 : _a2.role)) return;
  const members = X.members();
  const msg = status();
  const where = h("select", { class: "auth-input" }, ...members.map((m) => h("option", { value: m.path }, `${"· ".repeat(Math.max(0, m.generation - 1))}${m.name || "Unnamed"} #${m.serial}`)));
  const area = h("textarea", { class: "auth-input bulk-area", rows: 9, spellcheck: "false", placeholder: BULK_HELP });
  const preview = h("div", { class: "bulk-preview" });
  const go2 = h("button", { class: "auth-btn", type: "submit", disabled: true }, "Add people");
  const form = h(
    "form",
    { class: "auth-form" },
    h("label", { class: "form-label" }, "Add under"),
    where,
    h("label", { class: "form-label" }, "People (one per line)"),
    area,
    preview,
    go2,
    msg
  );
  const o = overlay("Bulk add people", form, { leave: keeper(form) });
  const parsed = () => {
    var _a3;
    return parseBulk(area.value, (_a3 = X.person(where.value)) == null ? void 0 : _a3.gender);
  };
  const refresh = () => {
    var _a3;
    const r = parsed();
    go2.disabled = !r.count || r.errors.length > 0;
    go2.textContent = r.count ? `Add ${pluralize(r.count, "person")}` : "Add people";
    preview.replaceChildren(...r.errors.length ? r.errors.slice(0, 6).map((t) => h("div", { class: "bulk-err" }, h("i", { class: "fas fa-triangle-exclamation" }), " " + t)) : r.count ? [h("div", { class: "bulk-ok" }, h("i", { class: "fas fa-circle-check" }), ` ${pluralize(r.count, "person")} ready to add under ${((_a3 = X.person(where.value)) == null ? void 0 : _a3.name) || "this person"}`)] : []);
  };
  area.addEventListener("input", refresh);
  where.addEventListener("change", refresh);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const r = parsed();
    if (!r.count || r.errors.length || area.readOnly) return;
    area.readOnly = go2.disabled = true;
    say(msg, "Adding…", false);
    const { added, state } = await X.bulkAdd(where.value, r.people);
    say(msg, state || `Added ${pluralize(added, "person")}.`, !!state);
    setTimeout(o.close, state ? 2e3 : 900);
  });
  return o;
}
const toTime = (s) => {
  const d = parseDate(s);
  return d ? Date.UTC(d.y, d.m - 1, d.d) : null;
};
const fold = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
function closeNames(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 2 || a.length < 5) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length] <= 2;
}
function findProblems() {
  const ms = X.members();
  const rows = ms.map((m) => ({ m, p: X.person(m.path) })).filter((r) => r.p);
  const out = [];
  const add = (sev, text2, path) => out.push({ sev, text: text2, path });
  const today = Date.now();
  const serials = /* @__PURE__ */ new Map();
  rows.forEach((r) => {
    if (r.m.serial != null) serials.set(r.m.serial, (serials.get(r.m.serial) || 0) + 1);
  });
  for (const [s, n] of serials) if (n > 1) add("error", `Serial #${s} is used by ${n} people`, rows.find((r) => r.m.serial === s).m.path);
  let noDob = 0;
  rows.forEach(({ m, p }) => {
    const nm = p.name || "Unnamed";
    const b = toTime(p.dob), d = toTime(p.dod);
    if (!p.name) add("warn", `Person #${m.serial} has no name`, m.path);
    if (!p.gender) add("warn", `${nm} has no gender`, m.path);
    if (b && d && d < b) add("error", `${nm} died before being born`, m.path);
    if (b && b > today) add("warn", `${nm} has a birth date in the future`, m.path);
    if (b && !d && !isGone(p) && (today - b) / 315576e5 > 110) add("warn", `${nm} would be over 110 years old, but is not marked deceased`, m.path);
    if (!b && !isGone(p)) noDob++;
    if (m.relation !== "spouse" && p.maritalStatus === "Married" && !m.spousesCount) add("warn", `${nm} is marked Married but has no spouse recorded`, m.path);
    if (m.relation === "spouse" && p.maritalStatus === "Single") add("warn", `${nm} is a spouse but marked Single`, m.path);
    if (m.relation === "child" && b) {
      const parentPaths = [];
      const up = m.path.replace(/\.children\[\d+\]$/, "");
      parentPaths.push(up);
      const asSpouse = up.replace(/\.spouses\[\d+\]$/, "");
      if (asSpouse !== up) parentPaths.push(asSpouse);
      parentPaths.forEach((pp) => {
        const par = X.person(pp);
        if (!par) return;
        const pb = toTime(par.dob), pd = toTime(par.dod);
        const pn = par.name || "Unnamed";
        if (pb && b < pb) add("error", `${nm} was born before their parent ${pn}`, m.path);
        else if (pb && (b - pb) / 315576e5 < 12) add("warn", `${pn} would be under 12 when ${nm} was born`, m.path);
        if (pd && b - pd > 300 * 864e5) add("warn", `${nm} was born more than 9 months after ${pn} died`, m.path);
      });
    }
    (Array.isArray(p.links) ? p.links : []).forEach((l) => {
      if (l && !serials.has(l.serial)) add("warn", `${nm} is linked to #${l.serial}, who is not in the tree`, m.path);
    });
    if (p.coParent != null && !serials.has(p.coParent)) add("warn", `${nm}'s other parent #${p.coParent} is not in the tree`, m.path);
  });
  if (noDob) out.push({ sev: "info", text: `${pluralize(noDob, "living person")} ${noDob === 1 ? "has" : "have"} no date of birth`, path: null });
  const rank = { error: 0, warn: 1, info: 2 };
  return out.sort((a, b) => rank[a.sev] - rank[b.sev]);
}
function findDuplicates() {
  const rows = X.members().map((m) => ({ m, p: X.person(m.path) })).filter((r) => r.p && r.p.name);
  const groups = [];
  const used = /* @__PURE__ */ new Set();
  rows.forEach((a, i) => {
    if (used.has(i)) return;
    const na = fold(a.p.name);
    const same2 = [a];
    rows.forEach((b, j) => {
      if (j <= i || used.has(j)) return;
      const nb = fold(b.p.name);
      const sameBirth = a.p.dob && a.p.dob === b.p.dob;
      if (na === nb || sameBirth && closeNames(na, nb)) {
        same2.push(b);
        used.add(j);
      }
    });
    if (same2.length > 1) {
      used.add(i);
      const births = new Set(same2.map((r) => r.p.dob).filter(Boolean));
      const sure = same2.length > births.size && births.size === 1 && same2.every((r) => r.p.dob);
      groups.push({ rows: same2, why: sure ? "Same name and same birth date" : "Same name", strong: sure });
    }
  });
  return groups.sort((a, b) => Number(b.strong) - Number(a.strong));
}
function openChecks() {
  var _a2;
  if (!["admin", "root"].includes((_a2 = getSession()) == null ? void 0 : _a2.role)) return;
  const problems = findProblems();
  const dups = findDuplicates();
  let tab = "problems";
  const list = h("div", { class: "mg-list" });
  const tabs = h("div", { class: "mg-tabs" });
  const body2 = h("div", { class: "auth-form acct" }, tabs, list);
  const o = overlay("Check data", body2);
  const icon2 = { error: "circle-xmark", warn: "triangle-exclamation", info: "circle-info" };
  const draw2 = () => {
    tabs.replaceChildren(
      h("button", { type: "button", class: "mg-tab" + (tab === "problems" ? " on" : ""), onclick: () => {
        tab = "problems";
        draw2();
      } }, `Problems (${problems.length})`),
      h("button", { type: "button", class: "mg-tab" + (tab === "dups" ? " on" : ""), onclick: () => {
        tab = "dups";
        draw2();
      } }, `Duplicates (${dups.length})`)
    );
    if (tab === "problems") {
      list.replaceChildren(...problems.length ? problems.slice(0, 200).map((p) => h(
        "button",
        { type: "button", class: "chk-row " + p.sev, disabled: !p.path, onclick: () => p.path && openPerson(p.path) },
        h("i", { class: "fas fa-" + icon2[p.sev] }),
        h("span", {}, p.text)
      )) : [h("p", { class: "auth-hint" }, "No problems found. The dates and links all make sense.")]);
    } else {
      list.replaceChildren(...dups.length ? dups.slice(0, 100).map((g) => h(
        "div",
        { class: "mg-card" },
        h("div", { class: "mg-title" }, h("strong", {}, g.rows[0].p.name), h("span", { class: "mg-field" }, g.why + (g.strong ? " (likely the same person)" : ""))),
        ...g.rows.map((r) => h(
          "button",
          { type: "button", class: "chk-row info", onclick: () => openPerson(r.m.path) },
          h("i", { class: "fas fa-user" }),
          h("span", {}, `#${r.m.serial} ${r.p.name}` + (r.p.dob ? `, born ${fmt(parseDate(r.p.dob))}` : "") + (r.m.ownerName ? `, ${r.m.relation === "child" ? "child" : "spouse"} of ${r.m.ownerName}` : ""))
        ))
      )) : [h("p", { class: "auth-hint" }, "No duplicate names found.")]);
    }
  };
  draw2();
  return o;
}
function askDuplicate(type, name, matches) {
  return new Promise((resolve) => {
    let done2 = false;
    const finish = (v) => {
      if (done2) return;
      done2 = true;
      o.close();
      resolve(v);
    };
    const who = (m) => `#${m.serial}${m.dob ? ", born " + fmt(parseDate(m.dob)) : ""}${m.ownerName ? `, ${m.relation === "child" ? "child" : "spouse"} of ${m.ownerName}` : ""}`;
    const body2 = h(
      "div",
      { class: "auth-form acct" },
      h("p", { class: "auth-hint" }, `${matches.length === 1 ? "Someone" : "People"} called "${name}" ${matches.length === 1 ? "is" : "are"} already in the tree. If it is the same person, do not add a copy.`),
      ...matches.map((m) => h(
        "div",
        { class: "mg-card" },
        h("div", { class: "mg-title" }, h("strong", {}, m.name), h("span", { class: "mg-field" }, who(m))),
        type === "spouse" ? h("button", { type: "button", class: "ps-btn ok", onclick: () => finish({ use: m.serial }) }, h("i", { class: "fas fa-link" }), " Yes, this is the person: link as spouse") : h("button", { type: "button", class: "ps-btn", onclick: () => {
          finish("cancel");
          openPerson(m.path);
        } }, "Look at this person")
      )),
      h(
        "div",
        { class: "mg-btns" },
        h("button", { type: "button", class: "ps-btn", onclick: () => finish("new") }, "No, add a new person"),
        h("button", { type: "button", class: "ps-btn", onclick: () => finish("cancel") }, "Cancel")
      )
    );
    const o = overlay("Already in the tree?", body2, { onClose: () => finish("cancel") });
  });
}
function ancestry(path) {
  const chain = [{ path: "root", kind: "person" }];
  const re2 = /(spouses|children)\[(\d+)\]/g;
  let prefix = "root", m;
  while ((m = re2.exec(path)) !== null) {
    prefix += `.${m[1]}[${m[2]}]`;
    chain.push({ path: prefix, kind: m[1] === "spouses" ? "spouse" : "child" });
  }
  return chain;
}
function shajraEntries(path) {
  const out = [];
  let under = null;
  for (const c of ancestry(path)) {
    const m = X.person(c.path);
    if (!m) continue;
    if (c.kind === "spouse") {
      under = { path: c.path, m };
      continue;
    }
    const parent = out[out.length - 1];
    if (parent) {
      const spouses = parent.m.spouses || [];
      const named = m.coParent != null && X.members().find((x) => x.serial === m.coParent);
      const only = spouses.length === 1 ? { path: `${parent.path}.spouses[0]`, m: spouses[0] } : null;
      parent.mate = under || (named ? { path: named.path, m: X.person(named.path) } : only);
    }
    under = null;
    out.push({ path: c.path, m });
  }
  return out;
}
const couple = (x) => [x, x.mate].filter((p) => p == null ? void 0 : p.m).sort((a, b) => (a.m.gender === "Female") - (b.m.gender === "Female"));
function lineageSection(path) {
  const m = X.person(path);
  if (!m) return null;
  const line = shajraEntries(path);
  if (line.length < 2 || ancestry(path).slice(-1)[0].kind === "spouse") return null;
  const name = (p) => p.m.name || "Unnamed";
  const son = (p) => p.gender === "Female" ? "daughter" : "son";
  const up = line.slice().reverse();
  const text2 = up.slice(1).reduce((said, parents, i) => `${said}, ${son(up[i].m)} of ${couple(parents).map(name).join(" and ")}`, name(up[0]));
  const copy = h("button", { type: "button", class: "ps-btn" }, h("i", { class: "fas fa-copy" }), " Copy");
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(text2);
      copy.textContent = "Copied";
    } catch (e) {
      copy.textContent = "Could not copy";
    }
    setTimeout(() => {
      copy.innerHTML = '<i class="fas fa-copy"></i> Copy';
    }, 1600);
  };
  const life = (p) => {
    var _a2, _b2;
    const born = (_a2 = parseDate(p.m.dob)) == null ? void 0 : _a2.y, died = (_b2 = parseDate(p.m.dod)) == null ? void 0 : _b2.y;
    return born || died ? h("small", {}, ` ${born || "?"}–${died || ""}`) : null;
  };
  const go2 = (p) => h(
    "button",
    { type: "button", "data-goto": p.path, onclick: () => {
      var _a2;
      (_a2 = document.querySelector(".ps-overlay .auth-x")) == null ? void 0 : _a2.click();
      openPerson(p.path);
    } },
    h("b", {}, name(p)),
    life(p)
  );
  return h(
    "section",
    { class: "ps-section" },
    h("h3", {}, "Lineage (shajra)"),
    h("ol", { class: "ps-shajra" }, ...line.map((x, i) => h(
      "li",
      { class: i === line.length - 1 ? "me" : "" },
      couple(x).flatMap((p, n) => n ? [h("span", {}, "&"), go2(p)] : [go2(p)])
    ))),
    h("div", { class: "ps-actions" }, copy)
  );
}
function openCompare(pathA) {
  var _a2;
  const people = X.members();
  const select = h(
    "select",
    { class: "auth-input" },
    h("option", { value: "" }, "Choose a person…"),
    ...people.filter((p) => p.path !== pathA).map((p) => h("option", { value: p.path }, `${p.name || "Unnamed"} #${p.serial}`))
  );
  const out = h("div", { class: "cmp" });
  const body2 = h("div", { class: "auth-form" }, h("p", { class: "auth-hint" }, `Compare ${((_a2 = X.person(pathA)) == null ? void 0 : _a2.name) || "this person"} with:`), select, out);
  const o = overlay("Compare", body2);
  const facts = (path) => {
    const p = X.person(path), info = people.find((x) => x.path === path) || {};
    const gone = isGone(p), b = parseDate(p.dob), d = parseDate(p.dod), age = X.ageOf(p);
    return {
      Name: p.name || "Unnamed",
      Gender: p.gender || "—",
      Born: b ? fmt(b) : "—",
      [gone ? "Died" : "Age"]: gone ? d ? fmt(d) + (age != null ? `, aged ${age}` : "") : "Deceased" : age != null ? String(age) : "—",
      Religion: p.religion || "—",
      Place: placeOf(p.address) || "—",
      Generation: String(info.generation || "—"),
      Spouses: String(info.spousesCount ?? 0),
      Children: String(info.childrenCount ?? 0)
    };
  };
  const draw2 = () => {
    out.replaceChildren();
    if (!select.value) return;
    const A = facts(pathA), B = facts(select.value);
    const keys2 = [.../* @__PURE__ */ new Set([...Object.keys(A), ...Object.keys(B)])];
    const rel = X.relation(pathA, select.value);
    const ca = ancestry(pathA).filter((c) => c.kind !== "spouse").map((c) => c.path);
    const cb = new Set(ancestry(select.value).filter((c) => c.kind !== "spouse").map((c) => c.path));
    const common = ca.filter((p) => cb.has(p)).pop();
    const lca = common ? X.person(common) : null;
    out.append(
      rel ? h("p", { class: "cmp-rel" }, h("i", { class: "fas fa-link" }), " " + rel) : h("p", { class: "auth-hint" }, "No family connection was found between them."),
      lca ? h("p", { class: "cmp-rel" }, h("i", { class: "fas fa-sitemap" }), " Closest shared ancestor on the tree: " + (lca.name || "Unnamed")) : null,
      h("table", { class: "cmp-table" }, ...keys2.map((k) => h("tr", { class: A[k] === B[k] ? "same" : "" }, h("th", {}, k), h("td", {}, A[k] ?? "—"), h("td", {}, B[k] ?? "—"))))
    );
  };
  select.onchange = draw2;
  return o;
}
const seenKey = () => "lastSeen:" + (currentFamily() || "");
async function loadChanges() {
  try {
    const res = await serverFetch(`/public/family/${encodeURIComponent(currentFamily())}/changes`);
    return res.ok ? await res.json() : [];
  } catch (e) {
    return [];
  }
}
async function markNewDot() {
  var _a2;
  const btn = document.querySelector('.view-btn[data-view="overview"]');
  if (!btn || !currentFamily() || !featureOn("news") || !seesChanges()) return;
  (_a2 = btn.querySelector(".new-dot")) == null ? void 0 : _a2.remove();
  let seen2 = Number(localStorage.getItem(seenKey()) || 0);
  if (!seen2) {
    try {
      localStorage.setItem(seenKey(), String(Date.now()));
    } catch (e) {
    }
    return;
  }
  const fresh = (await loadChanges()).filter((c) => c.at > seen2).length;
  if (fresh) btn.append(h("span", { class: "new-dot", title: fresh + " new changes" }, String(Math.min(fresh, 9))));
}
function newsPane() {
  const box2 = h("div", { class: "ov-pane" }, h("p", { class: "auth-hint" }, "Loading…"));
  const seen2 = Number(localStorage.getItem(seenKey()) || 0);
  loadChanges().then((list) => {
    var _a2;
    if (!list.length) {
      box2.replaceChildren(h("div", { class: "ov-empty" }, h("i", { class: "fas fa-bell" }), h("strong", {}, "Nothing new yet")));
      return;
    }
    const day = (t) => new Date(t).toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
    const nodes = [];
    let last = "";
    list.forEach((c) => {
      const d = day(c.at);
      if (d !== last) {
        nodes.push(h("h3", { class: "ov-h" }, d));
        last = d;
      }
      nodes.push(h(
        "div",
        { class: "ov-row news" + (c.at > seen2 ? " fresh" : "") },
        h("span", { class: "ov-ico" }, h("i", { class: "fas fa-pen-nib" })),
        h("span", { class: "ov-main" }, h("strong", {}, c.text), h("small", {}, new Date(c.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })))
      ));
    });
    box2.replaceChildren(...nodes);
    try {
      localStorage.setItem(seenKey(), String(Date.now()));
    } catch (e) {
    }
    (_a2 = document.querySelector('.view-btn[data-view="overview"] .new-dot')) == null ? void 0 : _a2.remove();
  });
  return box2;
}
const extras = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  ROLE_NAMES,
  askDuplicate,
  findDuplicates,
  findProblems,
  group,
  initExtras,
  inviteLink,
  openBulkAdd,
  openChecks,
  openCompare,
  openConflicts,
  openManage,
  openPerson,
  openSettings,
  openSuggest,
  parseBulk,
  refreshInboxBadge,
  renderOverview,
  renderSoon,
  searchFor,
  selectRow,
  shareLink,
  sharePerson,
  switchRow,
  switches
}, Symbol.toStringTag, { value: "Module" }));
const GROUPS = [
  ["Views", [["chart", "Chart"], ["connections", "Connections"], ["browse", "Browse"], ["directory", "Directory"], ["overview", "Overview"]]],
  ["Extras", [["poster", "Poster"], ["image", "Save poster"], ["movie", "Movie"]]],
  ["Events, news", [["upcoming", "Upcoming"], ["events", "Events"], ["stats", "Statistics"], ["timeline", "Timeline"], ["news", "What's new"]]],
  ["Tools", [["search", "Search"], ["suggest", "Suggestions"], ["share", "Share"]]]
];
const TYPES = { visitor: "Visitor", ...ROLE_NAMES };
const cacheKey = () => {
  const s = getSession();
  return `fam_off:${currentFamily()}:${s ? `${s.role}:${s.label}` : ""}`;
};
function loadFeatures(changed) {
  if (!currentFamily()) return;
  let last = null;
  try {
    last = localStorage.getItem(cacheKey());
  } catch (e) {
  }
  const use = (list) => {
    setOff(list);
    applySettings();
    changed();
  };
  if (last) {
    try {
      use(JSON.parse(last));
    } catch (e) {
      last = null;
    }
  }
  serverFetch(`/public/family/${encodeURIComponent(currentFamily())}/features`).then((r) => r.ok ? r.json() : null).then((out) => {
    if (!Array.isArray(out == null ? void 0 : out.off) || JSON.stringify(out.off) === last) return;
    try {
      localStorage.setItem(cacheKey(), JSON.stringify(out.off));
    } catch (e) {
    }
    use(out.off);
  }).catch(() => {
  });
}
async function openFeatures() {
  var _a2;
  const body2 = h("div", { class: "auth-form set-sheet" });
  const o = overlay("Features", body2);
  o.box.classList.add("set-overlay");
  const msg = status();
  const root = ((_a2 = getSession()) == null ? void 0 : _a2.role) === "root";
  const family = `/family/${encodeURIComponent(currentFamily())}`;
  let mine, above, users;
  try {
    const [access, list] = await Promise.all([api(family + "/access"), api(family + "/users")]);
    mine = { roles: {}, users: {}, ...access.mine };
    above = access.above;
    users = list.filter((u) => root || u.role !== "admin");
  } catch (e) {
    say(msg, e.message);
    body2.append(msg);
    return;
  }
  const types = Object.keys(TYPES).filter((t) => root || t !== "admin");
  const legacy = familySettings().features;
  let type = "visitor", person = null;
  const inherited = (key) => {
    var _a3, _b2, _c, _d, _e;
    return (person ? (_a3 = mine.roles[person.role]) == null ? void 0 : _a3[key] : void 0) ?? ((_c = (_b2 = above == null ? void 0 : above.users) == null ? void 0 : _b2[person == null ? void 0 : person.id]) == null ? void 0 : _c[key]) ?? ((_e = (_d = above == null ? void 0 : above.roles) == null ? void 0 : _d[(person == null ? void 0 : person.role) || type]) == null ? void 0 : _e[key]) ?? legacy[key] !== false;
  };
  const locked = (key) => {
    var _a3, _b2, _c, _d;
    return !root && (((_b2 = (_a3 = above == null ? void 0 : above.users) == null ? void 0 : _a3[person == null ? void 0 : person.id]) == null ? void 0 : _b2[key]) ?? ((_d = (_c = above == null ? void 0 : above.roles) == null ? void 0 : _c[(person == null ? void 0 : person.role) || type]) == null ? void 0 : _d[key])) === false;
  };
  let saving2 = Promise.resolve();
  const toggle2 = (key, on2) => {
    const bag = person ? mine.users : mine.roles, name = person ? person.id : type;
    const own = { ...bag[name] };
    if (on2 === inherited(key)) delete own[key];
    else own[key] = on2;
    bag[name] = own;
    saving2 = saving2.then(() => api(family + "/access", "PUT", mine)).then(() => say(msg, "Saved", false), (e) => say(msg, e.message));
  };
  const draw2 = () => {
    const tab = (on2, label, pick2) => h("button", { type: "button", class: "mg-tab" + (on2 ? " on" : ""), onclick: () => {
      pick2();
      msg.textContent = "";
      draw2();
    } }, label);
    const row = ([key, title]) => {
      var _a3;
      if (locked(key)) {
        const b = switchRow(title, "Locked", false, () => {
        });
        b.disabled = true;
        return b;
      }
      const own = (_a3 = person ? mine.users[person.id] : mine.roles[type]) == null ? void 0 : _a3[key];
      return switchRow(title, null, own ?? inherited(key), (on2) => toggle2(key, on2));
    };
    body2.replaceChildren(
      h(
        "div",
        { class: "mg-tabs ft-tabs" },
        ...types.map((t) => tab(!person && type === t, TYPES[t], () => {
          type = t;
          person = null;
        })),
        users.length ? tab(!!person, "Person", () => {
          person = person || users[0];
        }) : null
      ),
      ...person ? [selectRow("Person", null, users.map((u) => [u.id, `${u.label} · ${ROLE_NAMES[u.role]}`]), person.id, (id) => {
        person = users.find((u) => u.id === id);
        draw2();
      })] : [],
      ...GROUPS.map(([title, rows]) => group(title, switches(...rows.map(row)))),
      msg
    );
  };
  draw2();
}
let data = null;
let expandState = {};
applySettings();
let currentView = (() => {
  const sv = effective("startView");
  return sv === "last" || sv === "default" ? localStorage.getItem("view") || "tree" : sv;
})();
if (currentView === "families") currentView = "relations";
document.addEventListener("DOMContentLoaded", async function() {
  var _a2, _b2;
  document.querySelector(".container").setAttribute("data-view", currentView);
  initBack(currentView);
  setupSearchAndFilters();
  (_a2 = document.getElementById("displayBtn")) == null ? void 0 : _a2.addEventListener("click", () => openSettings());
  const featuresBtn = document.getElementById("featuresBtn");
  if (featuresBtn) {
    featuresBtn.hidden = !["admin", "root"].includes((_b2 = getSession()) == null ? void 0 : _b2.role) || !currentFamily();
    featuresBtn.onclick = () => openFeatures();
  }
  const params = new URLSearchParams(location.search);
  adoptSharedFamily(params.get("family"));
  const signedIn = !!getSession();
  const invited = !signedIn && params.has("signin") ? { name: params.get("name") || "" } : null;
  if (params.has("signin")) history.replaceState(history.state, "", location.pathname);
  const container = document.querySelector(".container");
  container.setAttribute("role", uiRole());
  if (!signedIn) container.setAttribute("data-public", "");
  mountAccountUI();
  if (invited) showLogin("", invited);
  if (!currentFamily()) {
    showNoFamily();
    return;
  }
  loadFamilyTree();
});
function showNoFamily() {
  document.documentElement.dataset.empty = "";
  const ls = document.getElementById("loadingState");
  ls.style.display = "";
  ls.innerHTML = `<div class="no-family"><i class="fas fa-circle-info"></i><p><strong>No family</strong></p></div>`;
}
function getCurrentRole() {
  var _a2;
  return ((_a2 = document.querySelector(".container")) == null ? void 0 : _a2.getAttribute("role")) || "reader";
}
let filterByStat = null;
function setView(view) {
  if (!featureOn(VIEW_FEATURES[view])) view = "tree";
  currentView = view;
  localStorage.setItem("view", view);
  if (view === "tree") queueMicrotask(renderSoon);
  document.querySelector(".container").setAttribute("data-view", view);
  document.querySelectorAll(".view-btn").forEach((btn) => {
    const active = btn.dataset.view === view;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  });
  if (data) {
    applyViewVisibility();
    if (view === "tree" && treeKey() !== treeShows) renderTree();
  }
}
const VIEW_PANES = {
  tree: ["treeContent", "block"],
  list: ["listContent", "block"],
  diagram: ["diagramContent", "block"],
  relations: ["relationsContent", "block"],
  columns: ["columnsContent", "block"],
  overview: ["overviewContent", "block"]
};
let lastShownView = null;
function applyViewVisibility() {
  delete document.documentElement.dataset.empty;
  setFamilyDoc(data);
  applySettings();
  if (!featureOn(VIEW_FEATURES[currentView])) {
    setView("tree");
    return;
  }
  queueMicrotask(renderPinnedBar);
  document.querySelectorAll(".view-btn").forEach((btn) => {
    const active = btn.dataset.view === currentView;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  });
  const changed = lastShownView !== currentView;
  Object.entries(VIEW_PANES).forEach(([view, [id, display2]]) => {
    const pane = document.getElementById(id);
    if (!pane) return;
    pane.style.display = currentView === view ? display2 : "none";
    if (changed) pane.classList.toggle("pane-enter", currentView === view && lastShownView !== null);
  });
  lastShownView = currentView;
  if (currentView === "list") renderListView();
  else if (currentView === "diagram") renderDiagramView();
  else if (currentView === "relations") renderRelationsView();
  else if (currentView === "columns") renderColumnsView();
  else if (currentView === "overview") renderOverview();
}
function canSee(member, role = getCurrentRole()) {
  return true;
}
function safeGetByPath(path) {
  try {
    return getByPath(path) || null;
  } catch (e) {
    return null;
  }
}
let listSort = "family";
const LIST_SORTS = [
  { key: "family", label: "Family order", icon: "fa-sitemap" },
  { key: "generation", label: "Generation", icon: "fa-layer-group" },
  { key: "name", label: "Name A–Z", icon: "fa-arrow-down-a-z" },
  { key: "serial", label: "Serial", icon: "fa-hashtag" }
];
function ageOf(m) {
  const born = new Date(m.dob);
  if (!m.dob || isNaN(born)) return null;
  const end = m.dod && !isNaN(new Date(m.dod)) ? new Date(m.dod) : /* @__PURE__ */ new Date();
  let age = end.getFullYear() - born.getFullYear();
  if (end.getMonth() < born.getMonth() || end.getMonth() === born.getMonth() && end.getDate() < born.getDate()) age--;
  return age >= 0 && age < 130 ? age : null;
}
function renderListView() {
  const listEl = document.getElementById("listContent");
  if (!listEl) return;
  getCurrentRole();
  let members = collectMembers().filter((m) => {
    return true;
  });
  if (listSort === "name") members.sort((a, b) => (a.name || "~").localeCompare(b.name || "~"));
  else if (listSort === "serial") members.sort((a, b) => (a.serial ?? Infinity) - (b.serial ?? Infinity));
  else if (listSort === "generation") members = members.map((m, i) => [m, i]).sort((a, b) => a[0].generation - b[0].generation || a[1] - b[1]).map((p) => p[0]);
  const card2 = (m) => {
    const displayName = m.name || "Unnamed";
    const initial = displayName.trim().charAt(0).toUpperCase();
    const age = ageOf(m);
    const chips = [];
    if (m.maritalStatus) chips.push(`<span class="result-tag">${esc(m.maritalStatus)}</span>`);
    {
      const dead = isDeceasedMember(m);
      chips.push(`<span class="result-tag life ${dead ? "deceased" : "alive"}"><i class="fas fa-${dead ? "dove" : "seedling"}"></i> ${dead ? "Deceased" : "Alive"}</span>`);
    }
    if (age !== null) chips.push(`<span class="result-tag">${m.dod ? "Died aged " + age : age + " yrs"}</span>`);
    if (m.religion) chips.push(`<span class="result-tag">${esc(m.religion)}</span>`);
    const lines = relationLines(m);
    return `<div class="person-card${m.dod ? " deceased" : ""}" data-path="${m.path}" tabindex="0">
      <span class="result-avatar ${esc(String(m.gender).toLowerCase())}">${esc(initial)}</span>
      <div class="person-main">
        <div class="person-title"><strong>${esc(displayName)}</strong><small>#${m.serial ?? "N/A"}</small>${meBadgeHTML(m.path)}</div>
        ${lines.map((l) => `<small class="result-rel"><i class="fas ${l.icon}"></i>${l.text}</small>`).join("")}
        ${chips.length ? `<div class="person-chips">${chips.join("")}</div>` : ""}
      </div>
      <div class="person-counts">
        <span title="Spouses"><i class="fas fa-ring"></i>${m.spousesCount}</span>
        <span title="Children"><i class="fas fa-users"></i>${m.childrenCount}</span>
      </div>
    </div>`;
  };
  let body2;
  if (listSort === "generation") {
    const groups = {};
    members.forEach((m) => (groups[m.generation] = groups[m.generation] || []).push(m));
    body2 = Object.keys(groups).map((g) => `<h3 class="person-group">Generation ${g} <span>${groups[g].length}</span></h3><div class="person-grid">${groups[g].map(card2).join("")}</div>`).join("");
  } else body2 = `<div class="person-grid">${members.map(card2).join("")}</div>`;
  listEl.innerHTML = `
    <div class="list-bar">
      <span class="list-count">${members.length} ${members.length === 1 ? "person" : "people"}</span>
      <div class="list-sorts" role="group" aria-label="Sort people">
        ${LIST_SORTS.map((s) => `<button type="button" class="list-sort${s.key === listSort ? " active" : ""}" data-sort="${s.key}"><i class="fas ${s.icon}"></i> ${s.label}</button>`).join("")}
      </div>
    </div>${body2}`;
  const open = (target) => {
    const item = target.closest(".person-card");
    if (!item) return;
    setView("tree");
    navigateToPath(item.getAttribute("data-path"));
  };
  listEl.onclick = (e) => {
    const sort = e.target.closest(".list-sort");
    if (sort) {
      listSort = sort.dataset.sort;
      renderListView();
      return;
    }
    open(e.target);
  };
  listEl.onkeydown = (e) => {
    if (e.key === "Enter") open(e.target);
  };
}
let diagramZoom = 1;
let diagramLayout = localStorage.getItem("diagramLayout") === "horizontal" ? "horizontal" : "vertical";
function renderDiagramView() {
  const el = document.getElementById("diagramContent");
  if (!el || !data || !data.rootPerson) return;
  const prev = el.querySelector(".diagram-scroll");
  const scroll = prev ? { left: prev.scrollLeft, top: prev.scrollTop } : { left: 0, top: 0 };
  const prevRootNode = prev && prev.querySelector(".chart-person");
  const prevRootX = prevRootNode ? prevRootNode.getBoundingClientRect().left - prev.getBoundingClientRect().left : null;
  const people = collectMembers();
  const generations = people.reduce((n, m) => Math.max(n, m.generation), 0);
  const root = getComputedStyle(document.documentElement);
  chartType = { rem: parseFloat(root.fontSize), node: innerWidth <= 480 ? 0.78 : 0.85, font: root.getPropertyValue("--font-body") };
  el.innerHTML = `
    <div class="diagram-bar">
      <div class="diagram-legend">
        <span><i class="legend-dot male"></i>Male</span>
        <span><i class="legend-dot female"></i>Female</span>
        <span><i class="legend-dot deceased"></i>Deceased</span>
        <span class="diagram-stats">${people.length} people · ${generations} generation${generations === 1 ? "" : "s"}</span>
      </div>
      <div class="diagram-tools">
      <div class="diagram-zoom">
        <button type="button" class="diagram-text-btn" data-act="poster" title="Family poster"><i class="fas fa-scroll"></i> Poster</button>
      </div>
      <div class="diagram-zoom" role="group" aria-label="Branches">
        <button type="button" class="diagram-text-btn" data-act="expand" title="Expand all"><i class="fas fa-expand-arrows-alt"></i> Expand all</button>
        <button type="button" class="diagram-text-btn" data-act="collapse" title="Collapse all"><i class="fas fa-compress-arrows-alt"></i> Collapse all</button>
      </div>
      <div class="diagram-zoom" role="group" aria-label="Layout">
        <button type="button" class="diagram-text-btn${diagramLayout === "vertical" ? " active" : ""}" data-layout="vertical" title="Top down"><i class="fas fa-arrow-down-long"></i> Top-down</button>
        <button type="button" class="diagram-text-btn${diagramLayout === "horizontal" ? " active" : ""}" data-layout="horizontal" title="Left to right"><i class="fas fa-arrow-right-long"></i> Left-right</button>
      </div>
      <div class="diagram-zoom" role="group" aria-label="Zoom">
        <button type="button" class="icon-btn" data-zoom="-" title="Zoom out" aria-label="Zoom out"><i class="fas fa-minus"></i></button>
        <button type="button" class="diagram-zoom-level" data-zoom="reset" title="Reset zoom">${Math.round(diagramZoom * 100)}%</button>
        <button type="button" class="icon-btn" data-zoom="+" title="Zoom in" aria-label="Zoom in"><i class="fas fa-plus"></i></button>
      </div>
      </div>
    </div>
    <div class="diagram-scroll">
      <ul class="chart-tree${diagramLayout === "horizontal" ? " horizontal" : ""}" style="zoom:${diagramZoom}">${renderDiagramPerson(data.rootPerson, "root")}</ul>
    </div>
    <p class="diagram-hint"><i class="fas fa-hand"></i> Drag to pan</p>`;
  const scrollEl = el.querySelector(".diagram-scroll");
  scrollEl.scrollTop = scroll.top;
  const rootNode = scrollEl.querySelector(".chart-person");
  if (rootNode) {
    const vp = scrollEl.getBoundingClientRect();
    const rootX = rootNode.getBoundingClientRect().left - vp.left;
    const wantX = prevRootX !== null ? prevRootX : (vp.width - rootNode.offsetWidth) / 2;
    scrollEl.scrollLeft = Math.max(0, rootX - wantX);
    if (!prev && diagramLayout === "horizontal")
      scrollEl.scrollTop = Math.max(0, rootNode.getBoundingClientRect().top - vp.top - (vp.height - rootNode.offsetHeight) / 2);
  } else scrollEl.scrollLeft = scroll.left;
  let drag = null;
  let moved = false;
  scrollEl.onpointerdown = (e) => {
    if (e.button !== 0 || e.target.closest(".chart-node")) return;
    drag = { x: e.clientX, y: e.clientY, left: scrollEl.scrollLeft, top: scrollEl.scrollTop };
    moved = false;
    scrollEl.setPointerCapture(e.pointerId);
    scrollEl.classList.add("panning");
  };
  scrollEl.onpointermove = (e) => {
    if (!drag) return;
    moved = true;
    scrollEl.scrollLeft = drag.left - (e.clientX - drag.x);
    scrollEl.scrollTop = drag.top - (e.clientY - drag.y);
  };
  scrollEl.onpointerup = scrollEl.onpointercancel = () => {
    drag = null;
    scrollEl.classList.remove("panning");
  };
  el.onclick = (e) => {
    var _a2;
    const act = e.target.closest("[data-act]");
    if (act) {
      if (act.dataset.act === "poster") openPoster({ doc: () => data, members: collectMembers });
      else if (act.dataset.act === "expand") expandAll();
      else collapseAll();
      return;
    }
    const layoutBtn = e.target.closest("[data-layout]");
    if (layoutBtn) {
      diagramLayout = layoutBtn.dataset.layout;
      localStorage.setItem("diagramLayout", diagramLayout);
      (_a2 = el.querySelector(".diagram-scroll")) == null ? void 0 : _a2.remove();
      renderDiagramView();
      return;
    }
    const zoomBtn = e.target.closest("[data-zoom]");
    if (zoomBtn) {
      const step = zoomBtn.dataset.zoom;
      diagramZoom = step === "reset" ? 1 : Math.min(1.5, Math.max(0.5, +(diagramZoom + (step === "+" ? 0.1 : -0.1)).toFixed(2)));
      renderDiagramView();
      return;
    }
    const groupNode = e.target.closest(".chart-group");
    if (groupNode) {
      toggleDiagramSection(groupNode.dataset.toggle);
      return;
    }
    const personNode = e.target.closest(".chart-person");
    if (personNode && !moved) {
      const path = personNode.dataset.path;
      setView("tree");
      navigateToPath(path);
    }
  };
}
function personInitial(m, role) {
  return (m.name || "U").trim().charAt(0).toUpperCase();
}
function isDeceasedMember(m) {
  return !!(m.dod && m.dod.trim()) || (m.status || "").toLowerCase() === "deceased";
}
function personChip(m, path, role) {
  const name = m.name || "Unnamed";
  const cls = `${m.gender === "Female" ? "female" : "male"}${isDeceasedMember(m) ? " deceased" : ""}`;
  return `<button type="button" class="person-chip ${cls}" data-path="${path}" title="Open in tree">
    <span class="mini-avatar">${esc(personInitial(m))}</span>${esc(name)}<small>#${m.serial ?? "N/A"}</small></button>`;
}
let relA = null;
let relB = null;
function buildRelationGraph(role) {
  const nodes = /* @__PURE__ */ new Map();
  const node = (m, path) => {
    if (!nodes.has(path)) nodes.set(path, { m, path, up: [], down: [], spouse: [], sibling: [], cousin: [] });
    return nodes.get(path);
  };
  (function walk(member, path) {
    if (!member || !canSee(member, role)) return;
    const me = node(member, path);
    (member.spouses || []).forEach((sp, i) => {
      if (!canSee(sp, role)) ;
      const spPath = `${path}.spouses[${i}]`;
      const s = node(sp, spPath);
      me.spouse.push(spPath);
      s.spouse.push(path);
      (sp.children || []).forEach((ch, k) => {
        if (!canSee(ch, role)) ;
        const chPath = `${spPath}.children[${k}]`;
        const c = node(ch, chPath);
        c.up.push(spPath, path);
        s.down.push(chPath);
        me.down.push(chPath);
        walk(ch, chPath);
      });
    });
    (member.children || []).forEach((ch, i) => {
      if (!canSee(ch, role)) ;
      const chPath = `${path}.children[${i}]`;
      const c = node(ch, chPath);
      c.up.push(path);
      me.down.push(chPath);
      walk(ch, chPath);
    });
  })(data.rootPerson, "root");
  const idx = getRelationIndex();
  ["spouse", "sibling", "cousin"].forEach((type) => idx.edges[type].forEach((others, serial) => {
    const a = idx.bySerial.get(serial);
    if (!a || !nodes.has(a.path)) return;
    others.forEach((o) => {
      const b = idx.bySerial.get(o);
      if (b && nodes.has(b.path) && !nodes.get(a.path)[type].includes(b.path)) nodes.get(a.path)[type].push(b.path);
    });
  }));
  idx.coChildren.forEach((kids, parentSerial) => {
    const parent = idx.bySerial.get(parentSerial);
    if (!parent || !nodes.has(parent.path)) return;
    kids.forEach((k) => {
      const child = idx.bySerial.get(k);
      if (!child || !nodes.has(child.path)) return;
      nodes.get(child.path).up.push(parent.path);
      nodes.get(parent.path).down.push(child.path);
    });
  });
  return nodes;
}
function findRelationPath(nodes, from, to) {
  var _a2, _b2;
  if (!nodes.has(from) || !nodes.has(to)) return null;
  const prev = /* @__PURE__ */ new Map([[from, null]]);
  const queue = [from];
  while (queue.length) {
    const cur = queue.shift();
    if (cur === to) break;
    const n = nodes.get(cur);
    [["up", n.up], ["down", n.down], ["spouse", n.spouse], ["sibling", n.sibling], ["cousin", n.cousin]].forEach(([kind, list]) => {
      list.forEach((next2) => {
        if (prev.has(next2)) return;
        prev.set(next2, { from: cur, kind });
        queue.push(next2);
      });
    });
  }
  if (!prev.has(to)) return null;
  const chain = [];
  for (let at2 = to; at2; at2 = (_a2 = prev.get(at2)) == null ? void 0 : _a2.from) chain.unshift({ path: at2, via: ((_b2 = prev.get(at2)) == null ? void 0 : _b2.kind) || null });
  return chain;
}
function bloodTerm(ups, downs, female) {
  const pick2 = (m, f) => female ? f : m;
  const great = (n) => n > 0 ? n === 1 ? "great-" : `${n}x great-` : "";
  if (ups === 0 && downs === 0) return "the same person";
  if (ups === 0) return downs === 1 ? pick2("son", "daughter") : great(downs - 2) + pick2("grandson", "granddaughter");
  if (downs === 0) return ups === 1 ? pick2("father", "mother") : great(ups - 2) + pick2("grandfather", "grandmother");
  if (ups === 1 && downs === 1) return pick2("brother", "sister");
  if (ups === 1) return great(downs - 2) + pick2("nephew", "niece");
  if (downs === 1) return great(ups - 2) + pick2("uncle", "aunt");
  const degree = Math.min(ups, downs) - 1;
  const removed = Math.abs(ups - downs);
  const ord = ["", "1st", "2nd", "3rd"][degree] || `${degree}th`;
  return `${ord} cousin${removed ? ` ${removed}x removed` : ""}`;
}
const PARTNER_TERM = [[/grandfather$/, "grandmother"], [/grandmother$/, "grandfather"], [/uncle$/, "aunt"], [/aunt$/, "uncle"], [/^brother$/, "sister-in-law"], [/^sister$/, "brother-in-law"], [/^son$/, "daughter-in-law"], [/^daughter$/, "son-in-law"]];
function describeRelation(nodes, chain) {
  const first = nodes.get(chain[0].path).m;
  const last = nodes.get(chain[chain.length - 1].path).m;
  const nameA = first.name || "Unnamed";
  const nameB = last.name || "Unnamed";
  const kinds = chain.slice(1).map((s) => s.via);
  if (!kinds.length) return `${nameA} and ${nameB} are the same person.`;
  const lastFemale = last.gender === "Female";
  const strip = (arr) => arr.filter((k) => k !== "spouse");
  const expand = (arr) => arr.flatMap((k) => k === "sibling" ? ["up", "down"] : k === "cousin" ? ["up", "up", "down", "down"] : [k]);
  const blood = (list, female) => {
    const arr = expand(list);
    const ups = arr.filter((k) => k === "up").length;
    const downs = arr.filter((k) => k === "down").length;
    const ordered = arr.map((k) => k + ",").join("").match(/^(up,)*(down,)*$/);
    return ordered ? bloodTerm(ups, downs, female) : null;
  };
  const steps = expand(kinds).join(",");
  const inLaw = {
    "spouse,up": lastFemale ? "mother-in-law" : "father-in-law",
    "down,spouse": lastFemale ? "daughter-in-law" : "son-in-law",
    "spouse,up,down": lastFemale ? "sister-in-law" : "brother-in-law",
    "up,down,spouse": lastFemale ? "sister-in-law" : "brother-in-law"
  }[steps];
  if (inLaw) return `${nameB} is ${nameA}'s ${inLaw}.`;
  const spouseSteps = kinds.filter((k) => k === "spouse").length;
  if (kinds.length === 2 && spouseSteps === 2) {
    const shared = nodes.get(chain[1].path).m;
    return `${nameA} and ${nameB} are both married to ${shared.name || "Unnamed"}.`;
  }
  if (spouseSteps === 0) {
    let term = blood(kinds, lastFemale);
    if (term) {
      if (kinds[0] === "up" && /uncle|aunt|grand(father|mother)|cousin/.test(term)) {
        const viaMother = nodes.get(chain[1].path).m.gender === "Female";
        term = /cousin/.test(term) ? `${term} (${viaMother ? "mother's" : "father's"} side)` : `${viaMother ? "maternal" : "paternal"} ${term}`;
      }
      return `${nameB} is ${nameA}'s ${term}.`;
    }
  } else if (spouseSteps === 1 && kinds.length === 1) {
    return `${nameB} is ${nameA}'s ${lastFemale ? "wife" : "husband"}.`;
  } else if (spouseSteps === 1 && kinds[kinds.length - 1] === "spouse") {
    const relative = nodes.get(chain[chain.length - 2].path).m;
    let term = blood(strip(kinds), relative.gender === "Female");
    if (term) {
      if (relative.gender !== last.gender) {
        const swap = PARTNER_TERM.find(([re2]) => re2.test(term));
        if (swap) {
          let mine = term.replace(swap[0], swap[1]);
          if (/uncle$|aunt$/.test(mine)) mine += " (by marriage)";
          if (kinds[0] === "up" && /grand|uncle|aunt/.test(mine)) mine = `${nodes.get(chain[1].path).m.gender === "Female" ? "maternal" : "paternal"} ${mine}`;
          return `${nameB} is ${nameA}'s ${mine}.`;
        }
      }
      return `${nameB} is the ${lastFemale ? "wife" : "husband"} of ${nameA}'s ${term}, ${relative.name || "Unnamed"}.`;
    }
  } else if (spouseSteps === 1 && kinds[0] === "spouse") {
    const partner = nodes.get(chain[1].path).m;
    const term = blood(strip(kinds), lastFemale);
    if (term) return `${nameB} is the ${term} of ${nameA}'s ${partner.gender === "Female" ? "wife" : "husband"}, ${partner.name || "Unnamed"}.`;
  }
  return `${nameB} is related to ${nameA} through ${chain.length - 2} other ${chain.length === 3 ? "person" : "people"}, including marriage.`;
}
function renderRelationsView() {
  const el = document.getElementById("relationsContent");
  if (!el || !data || !data.rootPerson) return;
  const role = getCurrentRole();
  const nodes = buildRelationGraph(role);
  const label = (n) => `${n.m.name || "Unnamed"} #${n.m.serial ?? "N/A"}`;
  const byLabel = new Map([...nodes.values()].map((n) => [label(n), n.path]));
  const textOf2 = (path) => path && nodes.has(path) ? label(nodes.get(path)) : "";
  if (!relA) {
    const mp = meContext().mePath;
    if (mp && nodes.has(mp)) relA = mp;
  }
  if (relA && !nodes.has(relA)) relA = null;
  if (relB && !nodes.has(relB)) relB = null;
  const chain = relA && relB ? findRelationPath(nodes, relA, relB) : null;
  const hop = { up: "child of", down: "parent of", spouse: "married to", sibling: "sibling of", cousin: "cousin of" };
  let result = '<p class="col-empty">Pick two people</p>';
  if (relA && relB && !chain) result = '<p class="col-empty">No connection was found between these two people.</p>';
  if (chain) {
    const steps = chain.length - 1;
    result = `<div class="rel-summary"><span class="rel-badge"><i class="fas fa-link"></i></span>
        <div class="rel-summary-text"><small>Relationship</small><span>${esc(describeRelation(nodes, chain))}</span></div>
        <span class="rel-steps">${steps} step${steps === 1 ? "" : "s"}</span></div>
      <ol class="rel-chain">${chain.map((s, i) => `<li class="rel-step${i === 0 ? " first" : ""}${i === chain.length - 1 ? " last" : ""}">
        ${i ? `<span class="rel-hop"><i class="fas fa-arrow-down-long"></i> ${hop[s.via]}</span>` : ""}
        ${personChip(nodes.get(s.path).m, s.path)}</li>`).join("")}</ol>`;
  }
  el.innerHTML = `
    <datalist id="relPeople">${[...byLabel.keys()].map((k) => `<option value="${esc(k)}"></option>`).join("")}</datalist>
    <div class="rel-form">
      <label class="field-pill"><span class="rel-cap">From</span>
        <input id="relA" list="relPeople" placeholder="First person" value="${esc(textOf2(relA))}" autocomplete="off"></label>
      <button type="button" class="icon-btn" id="relSwap" title="Swap people" aria-label="Swap people"><i class="fas fa-right-left"></i></button>
      <label class="field-pill"><span class="rel-cap">To</span>
        <input id="relB" list="relPeople" placeholder="Second person" value="${esc(textOf2(relB))}" autocomplete="off"></label>
    </div>
    <div class="rel-result">${result}</div>`;
  const bind = (id, set) => el.querySelector(id).addEventListener("change", (e) => {
    const typed = e.target.value.trim();
    set(byLabel.get(typed) || null);
    renderRelationsView();
  });
  bind("#relA", (p) => {
    relA = p;
  });
  bind("#relB", (p) => {
    relB = p;
  });
  el.querySelector("#relSwap").onclick = () => {
    [relA, relB] = [relB, relA];
    renderRelationsView();
  };
  el.onclick = (e) => {
    const chip2 = e.target.closest(".person-chip");
    if (!chip2) return;
    setView("tree");
    navigateToPath(chip2.dataset.path);
  };
}
let columnsSel = ["root"];
function renderColumnsView() {
  const el = document.getElementById("columnsContent");
  if (!el || !data || !data.rootPerson) return;
  const role = getCurrentRole();
  const valid = [];
  for (const p2 of columnsSel) {
    const m = safeGetByPath(p2);
    if (!m || !canSee(m, role)) break;
    valid.push(p2);
  }
  columnsSel = valid.length ? valid : ["root"];
  const row = (m, path, selected) => {
    const hasKin = m.spouses && m.spouses.length || m.children && m.children.length;
    const meta = [m.maritalStatus, isDeceasedMember(m) ? "deceased" : ""].filter(Boolean).join(" · ");
    return `<button type="button" class="col-row${selected ? " selected" : ""}" data-path="${path}">
      <span class="result-avatar ${m.gender === "Female" ? "female" : "male"}${isDeceasedMember(m) ? " deceased" : ""}">${esc(personInitial(m))}</span>
      <span class="col-text"><strong>${esc(m.name || "Unnamed")}</strong>${meta ? `<small>${esc(meta)}</small>` : ""}</span>
      <small class="col-serial">#${m.serial ?? "N/A"}</small>
      ${hasKin ? '<i class="fas fa-chevron-right col-caret"></i>' : ""}
    </button>`;
  };
  const section = (title, icon2, parentPath, type, list, selectedPath) => {
    const rows = list.map((m, i) => ({ m, path: `${parentPath}.${type}[${i}]` })).filter((x) => canSee(x.m, role));
    if (!rows.length) return "";
    return `<h4 class="col-title"><i class="fas ${icon2}"></i> ${title} <span>${rows.length}</span></h4>
      ${rows.map((x) => row(x.m, x.path, x.path === selectedPath)).join("")}`;
  };
  const columns = [`<div class="col"><h4 class="col-title"><i class="fas fa-seedling"></i> Family head</h4>${row(data.rootPerson, "root", columnsSel[0] === "root")}</div>`];
  columnsSel.forEach((path, i) => {
    const parent = safeGetByPath(path);
    const next2 = columnsSel[i + 1];
    const body2 = section("Spouses", "fa-ring", path, "spouses", parent.spouses || [], next2) + section("Children", "fa-users", path, "children", parent.children || [], next2);
    columns.push(`<div class="col">${body2 || '<p class="col-empty">No spouses or children recorded.</p>'}</div>`);
  });
  const last = columnsSel[columnsSel.length - 1];
  const p = safeGetByPath(last);
  const age = ageOf({ dob: p.dob || "", dod: p.dod || "" });
  const facts = [
    ["fa-venus-mars", "Gender", p.gender],
    ["fa-heart", "Marital status", p.maritalStatus],
    ["fa-pray", "Religion", p.religion],
    ["fa-calendar-alt", "Born", formatDate(p.dob) ? formatDate(p.dob) + (age !== null && !p.dod ? ` (${age} yrs)` : "") : ""],
    ["fa-cross", "Died", formatDate(p.dod) ? formatDate(p.dod) + (age !== null ? ` (aged ${age})` : "") : ""],
    ["fa-phone", "Phone", p.phone],
    ["fa-envelope", "Email", p.email],
    ["fa-map-marker-alt", "Address", p.address]
  ].filter((f) => f[2]);
  const profile = `<aside class="col col-profile">
    <div class="profile-head">
      <span class="result-avatar big ${p.gender === "Female" ? "female" : "male"}${isDeceasedMember(p) ? " deceased" : ""}">${p.image ? `<img class="result-pic" data-picture="${esc(p.image)}" alt=""><span hidden>${esc(personInitial(p))}</span>` : esc(personInitial(p))}</span>
      <div><strong>${esc(p.name || "Unnamed")}</strong><small>#${p.serial ?? "N/A"} · Generation ${(last.match(/\.children\[/g) || []).length + 1}</small></div>
    </div>
    ${facts.map((f) => `<div class="profile-fact"><i class="fas ${f[0]}"></i><span><small>${f[1]}</small>${esc(f[2])}</span></div>`).join("")}
    ${p.notes ? `<p class="profile-notes">${esc(p.notes)}</p>` : ""}
    <button type="button" class="btn btn-outline" data-open="${last}"><i class="fas fa-sitemap"></i> Open in tree</button>
  </aside>`;
  const prev = el.querySelector(".columns-scroll");
  el.innerHTML = `<div class="columns-scroll">${columns.join("")}${profile}</div>
    <p class="diagram-hint"><i class="fas fa-hand-pointer"></i> Pick a person</p>`;
  hydratePictures(el);
  const scroller = el.querySelector(".columns-scroll");
  scroller.scrollLeft = prev && prev.scrollLeft ? scroller.scrollWidth : 0;
  el.onclick = (e) => {
    const open = e.target.closest("[data-open]");
    if (open) {
      setView("tree");
      navigateToPath(open.dataset.open);
      return;
    }
    const rowEl = e.target.closest(".col-row");
    if (!rowEl) return;
    const path = rowEl.dataset.path;
    const colIndex = [...el.querySelectorAll(".col:not(.col-profile)")].indexOf(rowEl.closest(".col"));
    columnsSel = columnsSel.slice(0, colIndex).concat(path);
    renderColumnsView();
    const s = el.querySelector(".columns-scroll");
    s.scrollTo({ left: s.scrollWidth, behavior: "smooth" });
  };
}
function toggleDiagramSection(sectionPath) {
  expandState[sectionPath] = !isExpanded(sectionPath);
  renderDiagramView();
}
const pen = document.createElement("canvas").getContext("2d");
let chartType = null;
function textWidth(text2, size, weight) {
  pen.font = `${weight} ${size * chartType.rem}px ${chartType.font}`;
  return pen.measureText(text2).width;
}
function groupWidth(label, icon2, count) {
  return Math.ceil((0.4 + icon2 + 1.2 + 0.9) * chartType.rem + textWidth(label, 0.78, 600) + textWidth(count, 0.68, 600));
}
function chartWidth(name, meta, serial) {
  const { rem, node } = chartType, wide = textWidth;
  return Math.ceil(34 + 1.2 * rem + Math.max(wide(name, node, 600), wide(meta, 0.72, 400)) + wide(serial, 0.7, 600));
}
function renderDiagramPerson(member, path) {
  getCurrentRole();
  const displayName = member.name || "Unnamed";
  const genderClass = member.gender === "Female" ? "female" : "male";
  const branches = [];
  if (member.spouses && member.spouses.length > 0) {
    const groupPath = `${path}.spouses`;
    const exp = isExpanded(groupPath);
    const inner = exp ? member.spouses.map((sp, i) => renderDiagramPerson(sp, `${path}.spouses[${i}]`)).join("") : "";
    branches.push(`
      <li>
        <div class="chart-node chart-group spouses" data-toggle="${groupPath}" style="contain-intrinsic-size:auto ${groupWidth("Spouses", 0.75, member.spouses.length)}px auto 18px">
          <i class="fas fa-chevron-right ${exp ? "expanded" : ""}"></i>
          <i class="fas fa-ring"></i> Spouses <span class="chart-count">${member.spouses.length}</span>
        </div>
        ${inner ? `<ul>${inner}</ul>` : ""}
      </li>`);
  }
  if (member.children && member.children.length > 0) {
    const groupPath = `${path}.children`;
    const exp = isExpanded(groupPath);
    const inner = exp ? member.children.map((ch, i) => renderDiagramPerson(ch, `${path}.children[${i}]`)).join("") : "";
    branches.push(`
      <li>
        <div class="chart-node chart-group children" data-toggle="${groupPath}" style="contain-intrinsic-size:auto ${groupWidth("Children", 0.94, member.children.length)}px auto 18px">
          <i class="fas fa-chevron-right ${exp ? "expanded" : ""}"></i>
          <i class="fas fa-users"></i> Children <span class="chart-count">${member.children.length}</span>
        </div>
        ${inner ? `<ul>${inner}</ul>` : ""}
      </li>`);
  }
  const isDeceased = !!(member.dod && member.dod.trim()) || (member.status || "").toLowerCase() === "deceased";
  const initial = displayName.trim().charAt(0).toUpperCase();
  const age = ageOf({ dob: member.dob || "", dod: member.dod || "" });
  const meta = [
    member.maritalStatus,
    age !== null ? isDeceased ? `died aged ${age}` : `${age} yrs` : isDeceased ? "deceased" : ""
  ].filter(Boolean);
  return `
    <li>
      <div class="chart-node chart-person ${genderClass}${isDeceased ? " deceased" : ""}" data-path="${path}" title="${esc(displayName)} · #${member.serial ?? "N/A"}" style="contain-intrinsic-size:auto ${chartWidth(displayName, meta.join(" · "), `#${member.serial ?? "N/A"}`)}px auto 34px">
        <span class="chart-avatar">${esc(initial)}</span>
        <span class="chart-text">
          <span class="chart-name">${esc(displayName)}</span>
          ${meta.length ? `<span class="chart-meta">${esc(meta.join(" · "))}</span>` : ""}
        </span>
        <span class="chart-serial">#${member.serial ?? "N/A"}</span>
      </div>
      ${branches.length ? `<ul>${branches.join("")}</ul>` : ""}
    </li>`;
}
function showTree() {
  document.getElementById("loadingState").style.display = "none";
  applyViewVisibility();
  initialTree();
  document.querySelector("#lastUpdated").textContent = GetDisplayTime(data.date ?? 0);
  afterTreeLoaded();
}
function offerStartTree(serverDoc) {
  const box2 = document.getElementById("loadingState");
  const offer = (icon2, label, fn) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-primary";
    btn.style.marginTop = ".5rem";
    btn.innerHTML = `<i class="fas fa-${icon2}"></i> ${label}`;
    btn.addEventListener("click", fn);
    box2.append(btn);
  };
  offer("plus", "Start tree", () => {
    data = { ...serverDoc, familyName: serverDoc.familyName || localStorage.getItem("fam_family_name") || "", rootPerson: { serial: 1, name: "", spouses: [], children: [] }, date: Date.now() };
    startingTree = true;
    showTree();
    showModal("edit", "root");
  });
  let kept = null;
  try {
    kept = JSON.parse(localStorage.getItem(oldKey()));
  } catch (e) {
  }
  if (kept == null ? void 0 : kept.rootPerson) offer("clock-rotate-left", "Use saved copy", () => {
    data = kept;
    showTree();
    uploadDataToServer(true);
  });
}
let startingTree = false;
const oldKey = () => localKey() + ":old";
async function deleteTree() {
  const { rootPerson, ...rest } = data;
  await saving;
  await api(familyPath() + "?base=" + serverDate, "POST", { ...rest, date: Date.now() });
  localStorage.removeItem(localKey());
  localStorage.removeItem(oldKey());
  reload();
}
function loadFamilyTree() {
  data = tidy(retrieveJsonLocally());
  if (data && !data.rootPerson) data = null;
  if (data) {
    serverDate = data.date || 0;
    showTree();
    if (canWrite()) sync.reset(data);
  }
  serverFetch(familyPath()).then((response) => {
    if (response.status === 404 && forgetMissingFamily()) {
      history.replaceState(history.state, "", location.pathname);
      showNoFamily();
      return null;
    }
    if (!response.ok) throw new Error(response.status === 404 ? 'family "' + currentFamily() + '" does not exist on the server yet' : "server answered " + response.status);
    return response.json();
  }).then((json) => {
    if (json === null) return;
    tidy(json);
    serverDate = (json == null ? void 0 : json.date) || 0;
    if (json == null ? void 0 : json.closed) {
      localStorage.removeItem(localKey());
      document.documentElement.dataset.empty = "";
      document.getElementById("loadingState").innerHTML = '<div class="no-family"><i class="fas fa-lock"></i><p><strong>Sign in</strong></p></div>';
      return;
    }
    if (!json || !json.rootPerson) {
      if (data && data.rootPerson) {
        localStorage.setItem(oldKey(), JSON.stringify(data));
        localStorage.removeItem(localKey());
        reload();
        return;
      }
      document.getElementById("loadingState").innerHTML = `
            <i class="fas fa-circle-info" style="color: var(--warning-color); margin-right: 0.5rem;"></i>
            No tree yet
          `;
      if (canWrite() && uiRole() !== "writer") offerStartTree(json || {});
      return;
    }
    if (isUpdateRequired(json) || !data && json) {
      data = json;
      storeJsonLocally(data);
      showTree();
      if (canWrite()) sync.reset(data);
    } else {
      document.getElementById("loadingState").innerHTML = `
            <i class="fas fa-exclamation-triangle" style="color: var(--warning-color); margin-right: 0.5rem;"></i>
            Failed to load family tree: data not available
          `;
    }
  }).catch((err) => {
    document.getElementById("loadingState").innerHTML = `
            <i class="fas fa-exclamation-triangle" style="color: var(--warning-color); margin-right: 0.5rem;"></i>
            Failed to load family tree: ${err.message}
          `;
  });
}
let bootDone = false;
const lastPersonKey = () => "lastPerson:" + (currentFamily() || "");
const pathBySerial = (serial) => {
  var _a2;
  return ((_a2 = collectMembers().find((m) => String(m.serial) === String(serial))) == null ? void 0 : _a2.path) || null;
};
function rememberPerson(path) {
  var _a2;
  const serial = (_a2 = safeGetByPath(path)) == null ? void 0 : _a2.serial;
  if (serial != null) {
    try {
      localStorage.setItem(lastPersonKey(), String(serial));
    } catch (e) {
    }
  }
}
function afterTreeLoaded() {
  if (bootDone) return;
  bootDone = true;
  const features = () => loadFeatures(() => {
    if (!featureOn(VIEW_FEATURES[currentView])) setView("tree");
    else if (currentView === "overview") renderOverview();
  });
  features();
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) features();
  });
  document.getElementById("movieBtn").onclick = () => openMovie({
    doc: () => data,
    members: collectMembers,
    person: safeGetByPath,
    me: () => {
      const s = meSerial();
      return s == null || !pathBySerial(s) ? null : { path: pathBySerial(s) };
    }
  });
  initExtras({
    person: safeGetByPath,
    members: collectMembers,
    ageOf,
    relationLines,
    openPhotoViewer,
    setView,
    navigate: navigateToPath,
    filterBy: (type, value2) => filterByStat == null ? void 0 : filterByStat(type, value2),
    isReader: () => getCurrentRole() === "reader",
    canWrite,
    me: () => {
      const s = meSerial();
      return s == null ? null : { serial: s, path: pathBySerial(s) };
    },
    setMe,
    refreshSettings: () => {
      setFamilyDoc(data);
      applySettings();
      meCache = null;
      renderTree();
      if (currentView !== "tree") applyViewVisibility();
    },
    refreshTerms: () => {
      meCache = null;
      renderTree();
      if (currentView !== "tree") applyViewVisibility();
    },
    relationTerm: (p) => {
      const r = relationToMe(p);
      return r && r.term ? { term: termText(r.term) } : r;
    },
    canEditPerson: (m) => canWrite() && !isLockedPerson(m),
    relation: (a, b) => {
      const nodes = buildRelationGraph(getCurrentRole());
      const chain = findRelationPath(nodes, a, b);
      return chain ? describeRelation(nodes, chain) : null;
    },
    doc: () => data,
    save: () => uploadDataToServer(),
    deleteTree,
    changed: () => {
      invalidateRelationIndex();
      renderTree();
      updateStats();
      uploadDataToServer();
    },
    bulkAdd: bulkAddPeople
  });
  if (currentView === "overview") renderOverview();
  const params = new URLSearchParams(location.search);
  const shared = params.get("person");
  if (params.has("person") || params.has("family")) history.replaceState(history.state, "", location.pathname);
  if (shared) {
    const path = pathBySerial(shared);
    if (path) {
      setView("tree");
      navigateToPath(path);
      hideBackButton();
      openPerson(path);
    }
    return;
  }
  if (currentView === "tree") {
    let saved = null;
    try {
      saved = localStorage.getItem(lastPersonKey());
    } catch (e) {
    }
    const path = saved && pathBySerial(saved);
    if (path && path !== "root" && effective("startPerson") !== "root") {
      navigateToPath(path);
      hideBackButton();
    }
  }
}
const hideBackButton = () => {
  const b = document.getElementById("backToResultsBtn");
  if (b) b.style.display = "none";
};
let focusPath = null;
let cardBudget = 0;
const builtBranches = /* @__PURE__ */ new Set();
const laterBranches = /* @__PURE__ */ new Map();
const branchWatcher = new IntersectionObserver(
  (entries) => entries.forEach((e) => {
    if (e.isIntersecting) fillBranch(e.target);
  }),
  { rootMargin: "1000px 0px" }
);
const branchSize = (m) => [...m.spouses || [], ...m.children || []].reduce((n, c) => n + 1 + branchSize(c), 0);
function fillBranch(content) {
  const later2 = laterBranches.get(content);
  if (!later2) return;
  dropBranch(content);
  builtBranches.add(later2.path);
  cardBudget = 20;
  later2.build().forEach((el) => content.appendChild(el));
}
function dropBranch(content) {
  laterBranches.delete(content);
  branchWatcher.unobserve(content);
  content.style.minHeight = "";
}
let treeShows = "";
const treeKey = () => JSON.stringify([data, expandState, focusPath, getCurrentRole()]);
function focusOn(path) {
  focusPath = path && path !== "root" ? path : null;
  builtBranches.clear();
  renderTree();
  const c = document.getElementById("treeContent");
  if (c) bringIntoView(c, "start");
}
function buildFocusBar(path) {
  const prefixes = ["root"];
  const re2 = /\.(?:spouses|children)\[\d+\]/g;
  let m, acc = "root";
  while ((m = re2.exec(path.slice(4))) !== null) {
    acc += m[0];
    prefixes.push(acc);
  }
  const bar2 = document.createElement("nav");
  bar2.className = "focus-bar";
  bar2.setAttribute("aria-label", "Branch path");
  const crumbs = prefixes.map((p, i) => {
    const mem = safeGetByPath(p);
    const nm = (mem && mem.name ? mem.name : "Unnamed").split(" ")[0];
    const last = i === prefixes.length - 1;
    return last ? `<span class="crumb current" aria-current="page">${esc(nm)}</span>` : `<button type="button" class="crumb" onclick="focusOn('${p}')">${esc(nm)}</button><i class="fas fa-chevron-right crumb-sep"></i>`;
  }).join("");
  bar2.innerHTML = `<button type="button" class="focus-exit" onclick="focusOn(null)" title="Show full tree"><i class="fas fa-arrow-left"></i><span>Full tree</span></button>
    <div class="crumbs">${crumbs}</div>`;
  return bar2;
}
function toggleCardTools(btn) {
  const card2 = btn.closest(".member-card");
  const open = card2.classList.toggle("tools-open");
  btn.setAttribute("aria-expanded", open);
}
function renderTree() {
  invalidateRelationIndex();
  queueMicrotask(renderPinnedBar);
  queueMicrotask(renderSoon);
  if (!data || !data.rootPerson) return;
  document.getElementById("familyName").textContent = data.familyName || "Family Tree";
  const tg = document.querySelector(".tagline");
  if (tg) tg.textContent = data.tagline || "Discover your heritage, preserve your legacy";
  const container = document.getElementById("treeContent");
  container.innerHTML = "";
  branchWatcher.disconnect();
  laterBranches.clear();
  cardBudget = 40;
  let startPath = "root";
  let startMember = data.rootPerson;
  if (focusPath && focusPath !== "root") {
    const fm = safeGetByPath(focusPath);
    if (fm) {
      startPath = focusPath;
      startMember = fm;
    } else focusPath = null;
  }
  if (startPath !== "root") container.appendChild(buildFocusBar(startPath));
  container.appendChild(renderMember(startMember, null, startPath));
  treeShows = treeKey();
  updateStats();
}
function updateStats() {
  const el = document.getElementById("totalMembers");
  if (el) el.textContent = collectMembers().length;
}
function collectMembers() {
  const results = [];
  const role = getCurrentRole();
  const visible = (p) => !!p;
  const names = (list) => (list || []).filter(visible).map((p) => p.name).filter(Boolean);
  function walk(member, path, owner2, relation) {
    if (!member) return;
    results.push({
      name: member.name || "",
      serial: member.serial || null,
      gender: member.gender || "",
      maritalStatus: member.maritalStatus || "",
      spousesCount: (member.spouses && member.spouses.length || 0) + linkedRelatives(member, "spouse", role).length,
      childrenCount: (member.children && member.children.length || 0) + linkedChildren(member, role).length,
      dob: member.dob || "",
      dod: member.dod || "",
      status: member.status || "",
      religion: member.religion || "",
      address: member.address || "",
      alternateName: member.alternateName || "",
      story: member.story || "",
      generation: (path.match(/\.children\[/g) || []).length + 1,
      // Relatives, so a result can be recognised without opening it
      relation,
      ownerName: visible(owner2) && owner2.name || "",
      spouseNames: [...names(member.spouses), ...linkedRelatives(member, "spouse", role).map((r) => r.name).filter(Boolean)],
      childNames: [...names(member.children), ...linkedChildren(member, role).map((r) => r.name).filter(Boolean)],
      coParentName: (coParentOf(member, role) || {}).name || "",
      siblingNames: linkedRelatives(member, "sibling", role).map((r) => r.name).filter(Boolean),
      cousinNames: linkedRelatives(member, "cousin", role).map((r) => r.name).filter(Boolean),
      path
    });
    if (member.spouses) {
      member.spouses.forEach((sp, i) => walk(sp, `${path}.spouses[${i}]`, member, "spouse"));
    }
    if (member.children) {
      member.children.forEach((ch, i) => walk(ch, `${path}.children[${i}]`, member, "child"));
    }
  }
  if (data && data.rootPerson) walk(data.rootPerson, "root", null, "root");
  return results;
}
function relationLines(m) {
  const lines = [];
  if (m.ownerName) {
    const label = m.relation === "child" ? m.gender === "Female" ? "Daughter of" : m.gender === "Male" ? "Son of" : "Child of" : m.gender === "Female" ? "Wife of" : m.gender === "Male" ? "Husband of" : "Spouse of";
    lines.push({ icon: m.relation === "child" ? "fa-child" : "fa-ring", text: `${label} <b>${esc(m.ownerName)}</b>${m.coParentName ? ` &amp; <b>${esc(m.coParentName)}</b>` : ""}` });
  }
  const list = (arr) => esc(arr.length > 3 ? `${arr.slice(0, 3).join(", ")} +${arr.length - 3}` : arr.join(", "));
  if (m.spouseNames.length) lines.push({ icon: "fa-ring", text: `Spouse: <b>${list(m.spouseNames)}</b>` });
  if (m.childNames.length) lines.push({ icon: "fa-users", text: `Children: <b>${list(m.childNames)}</b>` });
  if (m.siblingNames.length) lines.push({ icon: "fa-people-arrows", text: `Siblings: <b>${list(m.siblingNames)}</b>` });
  if (m.cousinNames.length) lines.push({ icon: "fa-people-arrows", text: `Cousins: <b>${list(m.cousinNames)}</b>` });
  return lines;
}
const foldText = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
function withinEdits(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < best) best = cur[j];
    }
    if (best > max) return false;
    prev = cur;
  }
  return prev[b.length] <= max;
}
function matchQuery(m, q) {
  const tokens = foldText(q).split(/[\s,]+/).filter(Boolean);
  const nameWords = foldText(`${m.name} ${m.alternateName} ${m.religion}`).split(/[^a-z0-9]+/).filter(Boolean);
  const placeText = foldText(m.address);
  const placeWords = placeText.split(/[^a-z0-9]+/).filter(Boolean);
  const years2 = [m.dob, m.dod].map((d) => (/^(\d{4})/.exec(d || "") || [])[1]).filter(Boolean);
  let place2 = false;
  for (const t of tokens) {
    const bare = t.replace(/^#/, "");
    if (t.startsWith("#") || /^\d+$/.test(t)) {
      if (m.serial !== null && String(m.serial) === bare) continue;
      if (/^\d{4}$/.test(bare) && years2.includes(bare)) continue;
      return null;
    }
    if (nameWords.some((w) => w.includes(t))) continue;
    if (placeText.includes(t)) {
      place2 = true;
      continue;
    }
    if (t.length >= 4) {
      const tol = t.length >= 8 ? 2 : 1;
      if (nameWords.some((w) => withinEdits(t, w.slice(0, Math.max(t.length, 1)), tol) || withinEdits(t, w, tol))) continue;
      if (placeWords.some((w) => withinEdits(t, w, tol))) {
        place2 = true;
        continue;
      }
    }
    return null;
  }
  return { place: place2 };
}
function setupSearchAndFilters() {
  const input = document.getElementById("searchInput");
  const resultsBox = document.getElementById("searchResults");
  const clearBtn = document.getElementById("clearFiltersBtn");
  const backBtn = document.getElementById("backToResultsBtn");
  const genderSel = document.getElementById("filterGender");
  const maritalSel = document.getElementById("filterMarital");
  const childrenSel = document.getElementById("filterChildren");
  const spousesSel = document.getElementById("filterSpouses");
  const unifiedList = document.getElementById("filterResults");
  if (!input || !unifiedList) return;
  let lastResultsHTML = "";
  function computeAndRenderResults() {
    const q = (input.value || "").trim().toLowerCase();
    const gender = (genderSel == null ? void 0 : genderSel.value) || "";
    const marital = (maritalSel == null ? void 0 : maritalSel.value) || "";
    const children = (childrenSel == null ? void 0 : childrenSel.value) || "";
    const spouses = (spousesSel == null ? void 0 : spousesSel.value) || "";
    const members = collectMembers();
    const filtered = members.filter((m) => {
      if (gender && m.gender !== gender) return false;
      if (marital && m.maritalStatus !== marital) return false;
      if (children === "yes" && m.childrenCount <= 0) return false;
      if (children === "no" && m.childrenCount > 0) return false;
      if (spouses === "yes" && m.spousesCount <= 0) return false;
      if (spouses === "no" && m.spousesCount > 0) return false;
      if (q) {
        const info = matchQuery(m, q);
        if (!info) return false;
        m._place = info.place;
      }
      return true;
    }).slice(0, 300);
    getCurrentRole();
    const needle = q && !q.startsWith("#") ? q : "";
    const mark = (name) => {
      const safe = esc(name);
      if (!needle) return safe;
      const at2 = name.toLowerCase().indexOf(needle);
      return at2 < 0 ? safe : `${esc(name.slice(0, at2))}<mark>${esc(name.slice(at2, at2 + needle.length))}</mark>${esc(name.slice(at2 + needle.length))}`;
    };
    unifiedList.innerHTML = filtered.length ? filtered.map((m) => {
      const displayName = m.name || "Unnamed";
      const initial = displayName.trim().charAt(0).toUpperCase();
      const tags = [m.gender, m.maritalStatus].filter(Boolean).map((t) => `<span class="result-tag">${esc(t)}</span>`).join("") + `<span class="result-tag life ${isDeceasedMember(m) ? "deceased" : "alive"}"><i class="fas fa-${isDeceasedMember(m) ? "dove" : "seedling"}"></i> ${isDeceasedMember(m) ? "Deceased" : "Alive"}</span>`;
      const lines = relationLines(m);
      if (q && m._place && m.address) lines.unshift({ icon: "fa-location-dot", text: esc(m.address.length > 60 ? m.address.slice(0, 60) + "…" : m.address) });
      return `<div class="result-item" data-path="${m.path}" tabindex="0">
         <span class="result-avatar ${esc(String(m.gender).toLowerCase())}">${esc(initial)}</span>
         <span class="result-main">
           <strong>${mark(displayName)}</strong>
           <small>#${m.serial ?? "N/A"}</small>${meBadgeHTML(m.path)}
           ${lines.map((l) => `<small class="result-rel"><i class="fas ${l.icon}"></i>${l.text}</small>`).join("")}
         </span>
         <span class="result-tags">${tags}</span>
       </div>`;
    }).join("") : '<div class="no-results"><i class="fas fa-magnifying-glass"></i><strong>No one found</strong><span>Try a different name, a #serial, or reset the filters.</span></div>';
    unifiedList.onclick = (e) => {
      const item = e.target.closest(".result-item");
      if (!item) return;
      navigateToPath(item.getAttribute("data-path"));
    };
    unifiedList.onkeydown = (e) => {
      if (e.key !== "Enter") return;
      const item = e.target.closest(".result-item");
      if (item) navigateToPath(item.getAttribute("data-path"));
    };
    if (resultsBox) {
      resultsBox.style.display = "none";
      resultsBox.innerHTML = "";
    }
    lastResultsHTML = unifiedList.innerHTML;
    const countEl = document.getElementById("resultsCount");
    if (countEl) countEl.textContent = filtered.length ? `${filtered.length} ${filtered.length === 1 ? "member" : "members"}` : "";
  }
  const filterPanel = document.getElementById("filterPanel");
  const searchToggleBtn = document.getElementById("searchToggleBtn");
  const setSearchOpen = (open) => {
    if (!filterPanel || !searchToggleBtn) return;
    filterPanel.hidden = !open;
    searchToggleBtn.setAttribute("aria-expanded", String(open));
    if (open) input.focus();
  };
  searchToggleBtn == null ? void 0 : searchToggleBtn.addEventListener("click", () => setSearchOpen(filterPanel.hidden));
  const dataPanel = document.getElementById("dataPanel");
  const dataBtn = document.getElementById("dataBtn");
  const menus = [[dataBtn, dataPanel]].filter(([btn, panel]) => btn && panel);
  const closeMenus = () => menus.forEach(([btn, panel]) => {
    panel.hidden = true;
    btn.setAttribute("aria-expanded", "false");
  });
  menus.forEach(([btn, panel]) => btn.addEventListener("click", () => {
    const open = panel.hidden;
    closeMenus();
    panel.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
    panel.style.left = "";
    if (open && getComputedStyle(panel).position === "absolute") {
      const r = panel.getBoundingClientRect(), room = document.documentElement.clientWidth - 12;
      if (r.right > room) panel.style.left = room - r.right + "px";
    }
  }));
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".insights")) closeMenus();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeMenus();
  });
  dataPanel == null ? void 0 : dataPanel.addEventListener("click", () => setTimeout(closeMenus));
  filterByStat = (type, value2) => {
    if (input) input.value = "";
    if (genderSel) genderSel.value = type === "gender" ? value2 : "";
    if (maritalSel) maritalSel.value = type === "marital" ? value2 : "";
    if (childrenSel) childrenSel.value = "";
    if (spousesSel) spousesSel.value = "";
    setSearchOpen(true);
    computeAndRenderResults();
    unifiedList.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  let rafId = null;
  input.addEventListener("input", () => {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => {
      computeAndRenderResults();
      rafId = null;
    });
  });
  genderSel == null ? void 0 : genderSel.addEventListener("change", computeAndRenderResults);
  maritalSel == null ? void 0 : maritalSel.addEventListener("change", computeAndRenderResults);
  childrenSel == null ? void 0 : childrenSel.addEventListener("change", computeAndRenderResults);
  spousesSel == null ? void 0 : spousesSel.addEventListener("change", computeAndRenderResults);
  if (clearBtn) {
    clearBtn.addEventListener("click", () => {
      if (genderSel) genderSel.value = "";
      if (maritalSel) maritalSel.value = "";
      if (childrenSel) childrenSel.value = "";
      if (spousesSel) spousesSel.value = "";
      if (input) input.value = "";
      unifiedList.innerHTML = "";
      const countEl = document.getElementById("resultsCount");
      if (countEl) countEl.textContent = "";
    });
  }
  const clearSearchBtn = document.getElementById("clearSearchBtn");
  if (clearSearchBtn) {
    clearSearchBtn.addEventListener("click", () => {
      if (input) input.value = "";
      input == null ? void 0 : input.focus();
      computeAndRenderResults();
    });
  }
  if (backBtn) {
    backBtn.addEventListener("click", () => {
      setSearchOpen(true);
      unifiedList.innerHTML = lastResultsHTML;
      unifiedList.scrollIntoViewIfNeeded();
      backBtn.style.display = "none";
    });
  }
}
async function bringIntoView(el, block) {
  for (let i = 0; i < 3; i++) {
    el.scrollIntoView({ behavior: "instant", block });
    await new Promise((r) => requestAnimationFrame(r));
  }
}
async function navigateToPath(path) {
  if (!path) return;
  rememberPerson(path);
  const backBtn = document.getElementById("backToResultsBtn");
  if (backBtn) backBtn.style.display = "inline-flex";
  if (focusPath && !(path === focusPath || path.startsWith(focusPath + "."))) focusPath = null;
  const sectionPaths = [];
  let prefix = "root";
  const regex = /(?:^|\.)((?:spouses|children))\[(\d+)\]/g;
  let m;
  while ((m = regex.exec(path)) !== null) {
    const type = m[1];
    const index2 = m[2];
    sectionPaths.push(`${prefix}.${type}`);
    prefix = `${prefix}.${type}[${index2}]`;
  }
  sectionPaths.forEach((sp) => {
    expandState[sp] = true;
  });
  renderTree();
  for (const sp of sectionPaths) {
    const id = `section-${sp.replace(/[\[\].]/g, "-")}`;
    const el = document.getElementById(id);
    if (el) fillBranch(el);
    if (el && el.classList.contains("collapsed")) {
      toggleSection(sp);
      await new Promise((r) => requestAnimationFrame(r));
    }
  }
  await new Promise((r) => requestAnimationFrame(r));
  const card2 = document.querySelector(`.member-card[data-path="${path}"]`);
  if (card2) {
    await bringIntoView(card2, "center");
    card2.classList.add("highlight");
    card2.addEventListener("animationend", () => {
      card2.classList.remove("highlight");
    }, { once: true });
  }
}
const LINK_TYPES = { spouse: "Spouse", sibling: "Sibling", cousin: "Cousin" };
const LINK_ICONS = { spouse: "fa-ring", sibling: "fa-people-arrows", cousin: "fa-people-group" };
let relationIndexCache = null;
function invalidateRelationIndex() {
  relationIndexCache = null;
  branchSerials = null;
  meCache = null;
}
let meCache = null;
const meKey = () => "me:" + (currentFamily() || "");
function meSerial() {
  try {
    const v = localStorage.getItem(meKey());
    return v ? Number(v) : null;
  } catch (e) {
    return null;
  }
}
function setMe(serial) {
  try {
    if (serial == null) localStorage.removeItem(meKey());
    else localStorage.setItem(meKey(), String(serial));
  } catch (e) {
  }
  meCache = null;
  renderTree();
  if (currentView !== "tree") applyViewVisibility();
}
function meContext() {
  if (meCache) return meCache;
  const serial = meSerial();
  const mePath = serial != null && (data == null ? void 0 : data.rootPerson) ? pathBySerial(serial) : null;
  return meCache = mePath ? { nodes: buildRelationGraph(getCurrentRole()), mePath, terms: /* @__PURE__ */ new Map() } : { none: true };
}
function relationToMe(path) {
  const c = meContext();
  if (c.none) return null;
  if (path === c.mePath) return { self: true };
  if (c.terms.has(path)) return c.terms.get(path);
  let out = null;
  const chain = findRelationPath(c.nodes, c.mePath, path);
  if (chain && chain.length > 1) {
    const a = c.nodes.get(c.mePath).m.name || "Unnamed";
    const b = c.nodes.get(path).m.name || "Unnamed";
    const sentence = describeRelation(c.nodes, chain);
    const prefix = `${b} is ${a}'s `;
    if (sentence.startsWith(prefix)) out = { term: sentence.slice(prefix.length).replace(/\.$/, "") };
  }
  c.terms.set(path, out);
  return out;
}
const LOCAL_TERMS = {
  father: "abbu",
  mother: "ammi",
  son: "beta",
  daughter: "beti",
  brother: "bhai",
  sister: "behen",
  husband: "shauhar",
  wife: "biwi",
  "paternal grandfather": "dada",
  "paternal grandmother": "dadi",
  "maternal grandfather": "nana",
  "maternal grandmother": "nani",
  "paternal uncle": "chacha / taya",
  "maternal uncle": "mamu",
  "paternal aunt": "phupho",
  "maternal aunt": "khala",
  "paternal aunt (by marriage)": "chachi / tayi",
  "maternal aunt (by marriage)": "mami",
  "paternal uncle (by marriage)": "phupha",
  "maternal uncle (by marriage)": "khalu",
  nephew: "bhatija / bhanja",
  niece: "bhatiji / bhanji",
  grandson: "pota / nawasa",
  granddaughter: "poti / nawasi",
  "mother-in-law": "saas",
  "father-in-law": "sasur",
  "son-in-law": "damad",
  "daughter-in-law": "bahu",
  "sister-in-law": "bhabhi / nanad / saali",
  "brother-in-law": "devar / jeth / saala / behnoi",
  uncle: "chacha / mamu",
  aunt: "phupho / khala"
};
const localTermsOn = () => effective("terms") === "local";
const termText = (term) => localTermsOn() && LOCAL_TERMS[term] || term;
const meBadgeHTML = (path) => {
  const r = relationToMe(path);
  return r ? `<span class="me-badge${r.self ? " self" : ""}">${r.self ? "You" : "your " + termText(r.term).replace(/[&<>"]/g, "")}</span>` : "";
};
let branchSerials = null;
function branchSet() {
  if (uiRole() !== "writer" || !data) return null;
  return branchSerials = branchSerials || new Set((data._scope || []).map(Number));
}
const isLockedPerson = (member) => {
  const set = branchSet();
  return !!set && !set.has(Number(member == null ? void 0 : member.serial));
};
function getRelationIndex() {
  if (relationIndexCache) return relationIndexCache;
  const bySerial = /* @__PURE__ */ new Map();
  (function walk(m, path) {
    if (!m) return;
    if (m.serial != null) bySerial.set(m.serial, { member: m, path });
    (m.spouses || []).forEach((s, i) => walk(s, `${path}.spouses[${i}]`));
    (m.children || []).forEach((c, i) => walk(c, `${path}.children[${i}]`));
  })(data && data.rootPerson, "root");
  const edges = { spouse: /* @__PURE__ */ new Map(), sibling: /* @__PURE__ */ new Map(), cousin: /* @__PURE__ */ new Map() };
  const connect = (type, a, b) => {
    if (a === b || !bySerial.has(a) || !bySerial.has(b)) return;
    [[a, b], [b, a]].forEach(([x, y]) => {
      if (!edges[type].has(x)) edges[type].set(x, /* @__PURE__ */ new Set());
      edges[type].get(x).add(y);
    });
  };
  bySerial.forEach(({ member }, serial) => (member.links || []).forEach((l) => {
    if (edges[l.type]) connect(l.type, serial, l.serial);
  }));
  const sib = edges.sibling;
  const seen2 = /* @__PURE__ */ new Set();
  [...sib.keys()].forEach((start) => {
    if (seen2.has(start)) return;
    const group2 = /* @__PURE__ */ new Set();
    const stack2 = [start];
    while (stack2.length) {
      const s = stack2.pop();
      if (group2.has(s)) continue;
      group2.add(s);
      (sib.get(s) || []).forEach((n) => stack2.push(n));
    }
    group2.forEach((s) => {
      seen2.add(s);
      sib.set(s, new Set([...group2].filter((x) => x !== s)));
    });
  });
  const coChildren = /* @__PURE__ */ new Map();
  bySerial.forEach(({ member }, serial) => {
    const cp = member.coParent;
    if (cp == null || cp === serial || !bySerial.has(cp)) return;
    if (!coChildren.has(cp)) coChildren.set(cp, []);
    coChildren.get(cp).push(serial);
  });
  relationIndexCache = { bySerial, edges, coChildren };
  return relationIndexCache;
}
function linkedRelatives(member, type, role = getCurrentRole()) {
  if (!data || member.serial == null) return [];
  const idx = getRelationIndex();
  return [...idx.edges[type].get(member.serial) || []].map((serial) => ({ serial, ...idx.bySerial.get(serial) })).filter((r) => r.member && canSee(r.member, role)).map((r) => ({ serial: r.serial, name: r.member.name || "", path: r.path, member: r.member }));
}
function linkedChildren(member, role = getCurrentRole()) {
  if (!data || member.serial == null) return [];
  const idx = getRelationIndex();
  return (idx.coChildren.get(member.serial) || []).map((serial) => ({ serial, ...idx.bySerial.get(serial) })).filter((r) => r.member && canSee(r.member, role)).map((r) => ({ serial: r.serial, name: r.member.name || "", path: r.path, member: r.member }));
}
function coParentOf(member, role = getCurrentRole()) {
  if (!data || member.coParent == null) return null;
  const hit = getRelationIndex().bySerial.get(member.coParent);
  return hit && hit.member !== member && canSee(hit.member, role) ? { serial: member.coParent, name: hit.member.name || "", path: hit.path } : null;
}
function relativeLinksHTML(member) {
  const other = coParentOf(member);
  const otherParentRow = other ? `<div class="member-links other-parent"><i class="fas fa-user-group"></i><span class="link-label">Other parent</span>
        <button type="button" class="link-chip" data-serial="${other.serial}">${esc(other.name || "Unnamed")}</button></div>` : "";
  return otherParentRow + ["sibling", "cousin"].map((type) => {
    const list = linkedRelatives(member, type);
    if (!list.length) return "";
    return `<div class="member-links"><i class="fas ${LINK_ICONS[type]}"></i>
      <span class="link-label">${LINK_TYPES[type]}${list.length > 1 ? "s" : ""}</span>
      ${list.map((r) => `<button type="button" class="link-chip" data-serial="${r.serial}">${esc(r.name || "Unnamed")}</button>`).join("")}</div>`;
  }).join("");
}
function directLinks(serial) {
  const idx = getRelationIndex();
  const out = [];
  idx.bySerial.forEach(({ member }, ownerSerial) => (member.links || []).forEach((l, i) => {
    if (!LINK_TYPES[l.type] || !idx.bySerial.has(l.serial)) return;
    if (ownerSerial === serial) out.push({ type: l.type, other: l.serial, owner: ownerSerial });
    else if (l.serial === serial) out.push({ type: l.type, other: ownerSerial, owner: ownerSerial });
  }));
  return out;
}
let linkTarget = null;
let linksChanged = false;
function openLinkModal(path) {
  const member = getByPath(path);
  if (!member) return;
  if (member.serial == null) {
    note("No serial number");
    return;
  }
  linkTarget = member.serial;
  linksChanged = false;
  document.getElementById("linkSubtitle").textContent = member.name || "";
  document.getElementById("linkPerson").value = "";
  renderLinkModal();
  document.getElementById("linkModal").classList.add("show");
  document.getElementById("linkPerson").focus();
}
function renderLinkModal() {
  const idx = getRelationIndex();
  const role = getCurrentRole();
  const label = (m) => `${m.name || "Unnamed"} #${m.serial}`;
  document.getElementById("linkPeople").innerHTML = [...idx.bySerial.values()].filter((r) => r.member.serial !== linkTarget && canSee(r.member, role)).map((r) => `<option value="${esc(label(r.member))}"></option>`).join("");
  const rows = directLinks(linkTarget).map((l) => {
    const other = idx.bySerial.get(l.other).member;
    return `<div class="link-row"><span class="link-type ${l.type}">${LINK_TYPES[l.type]}</span>
      <span class="link-name">${esc(other.name || "Unnamed")} <small>#${other.serial}</small></span>
      <button type="button" class="link-remove" data-owner="${l.owner}" data-other="${l.other}" data-type="${l.type}" title="Remove link" aria-label="Remove link"><i class="fas fa-times"></i></button></div>`;
  });
  document.getElementById("linkList").innerHTML = rows.length ? rows.join("") : '<p class="col-empty">No links yet.</p>';
}
function afterLinkChange() {
  linksChanged = false;
  uploadDataToServer();
  invalidateRelationIndex();
  renderLinkModal();
  if (currentView === "tree") renderTree();
}
function addLink() {
  const input = document.getElementById("linkPerson");
  const type = document.querySelector('#linkModal [name="linkType"]:checked').value;
  const match = input.value.match(/#(\d+)\s*$/);
  const idx = getRelationIndex();
  const other = match && idx.bySerial.get(+match[1]);
  if (!other || other.member.serial === linkTarget) {
    input.setCustomValidity("Pick someone from the list");
    input.reportValidity();
    input.setCustomValidity("");
    return;
  }
  const already = directLinks(linkTarget).some((l) => l.type === type && l.other === other.member.serial);
  if (!already) {
    const me = idx.bySerial.get(linkTarget).member;
    me.links = me.links || [];
    me.links.push({ type, serial: other.member.serial });
    afterLinkChange();
  }
  input.value = "";
  input.focus();
}
function removeLink(owner2, other, type) {
  const idx = getRelationIndex();
  const holder = idx.bySerial.get(owner2).member;
  const target = owner2 === linkTarget ? other : linkTarget;
  holder.links = (holder.links || []).filter((l) => !(l.type === type && l.serial === target));
  if (!holder.links.length) delete holder.links;
  afterLinkChange();
}
function closeLinkModal() {
  document.getElementById("linkModal").classList.remove("show");
  if (linksChanged) {
    linksChanged = false;
    uploadDataToServer();
  }
}
document.getElementById("linkAddBtn").addEventListener("click", addLink);
document.getElementById("linkPerson").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    addLink();
  }
});
document.getElementById("linkList").addEventListener("click", (e) => {
  const btn = e.target.closest(".link-remove");
  if (btn) removeLink(+btn.dataset.owner, +btn.dataset.other, btn.dataset.type);
});
document.getElementById("linkModal").addEventListener("mousedown", (e) => {
  if (e.target.id === "linkModal") closeLinkModal();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && document.getElementById("linkModal").classList.contains("show")) closeLinkModal();
});
document.addEventListener("click", (e) => {
  const chip2 = e.target.closest(".link-chip");
  if (!chip2 || !data) return;
  const hit = getRelationIndex().bySerial.get(+chip2.dataset.serial);
  if (hit) navigateToPath(hit.path);
});
function readPins() {
  try {
    return JSON.parse(localStorage.getItem("pinnedPeople")) || [];
  } catch (e) {
    return [];
  }
}
function isPinned(serial) {
  return readPins().includes(serial);
}
function togglePin(serial) {
  const pins = readPins();
  const next2 = pins.includes(serial) ? pins.filter((s) => s !== serial) : [...pins, serial];
  try {
    localStorage.setItem("pinnedPeople", JSON.stringify(next2));
  } catch (e) {
  }
  document.querySelectorAll(`.member-card[data-serial="${serial}"]`).forEach((c) => c.classList.toggle("pinned", next2.includes(serial)));
  renderPinnedBar();
}
function renderPinnedBar() {
  const bar2 = document.getElementById("pinnedBar");
  if (!bar2) return;
  const role = getCurrentRole();
  const idx = data && data.rootPerson ? getRelationIndex() : null;
  const people = !idx ? [] : readPins().map((serial) => ({ serial, ...idx.bySerial.get(serial) })).filter((p) => p.member && canSee(p.member, role));
  bar2.hidden = !people.length;
  bar2.innerHTML = people.length ? `<span class="pinned-label"><i class="fas fa-thumbtack"></i> Pinned</span>
    ${people.map((p) => `<span class="pin-chip ${p.member.gender === "Female" ? "female" : "male"}">
      <button type="button" class="pin-go" data-serial="${p.serial}" title="Go to person">
        <span class="mini-avatar">${esc((p.member.name || "?").trim().charAt(0).toUpperCase())}</span><span class="pin-name">${esc(p.member.name || "Unnamed")}</span></button>
      <button type="button" class="pin-x" data-pin="${p.serial}" title="Unpin" aria-label="Unpin"><i class="fas fa-times"></i></button></span>`).join("")}` : "";
}
async function goToPinned(serial) {
  const hit = getRelationIndex().bySerial.get(serial);
  if (!hit) return;
  if (currentView !== "tree") setView("tree");
  await navigateToPath(hit.path);
  const back = document.getElementById("backToResultsBtn");
  if (back) back.style.display = "none";
}
(_b = document.getElementById("pinnedBar")) == null ? void 0 : _b.addEventListener("click", (e) => {
  const go2 = e.target.closest(".pin-go");
  if (go2) goToPinned(+go2.dataset.serial);
  const x = e.target.closest(".pin-x");
  if (x) togglePin(+x.dataset.pin);
});
function setBranchExpanded(path, open) {
  const root = safeGetByPath(path);
  if (!root) return;
  (function walk(m, p) {
    if (sectionCount(m, "spouses") > 0) expandState[`${p}.spouses`] = open;
    if (sectionCount(m, "children") > 0) expandState[`${p}.children`] = open;
    (m.spouses || []).forEach((s, i) => walk(s, `${p}.spouses[${i}]`));
    (m.children || []).forEach((c, i) => walk(c, `${p}.children[${i}]`));
  })(root, path);
  const old = document.querySelector(`.member-node[data-path="${path}"]`);
  if (!old) return;
  cardBudget = 40;
  old.replaceWith(renderMember(root, null, path));
  treeShows = treeKey();
}
function inlineEditOptions(field2) {
  getCurrentRole();
  switch (field2) {
    case "gender":
      return [["Male", "Male"], ["Female", "Female"]];
    case "maritalStatus":
      return ["Single", "Married", "Divorced", "Widowed", "Separated"].map((v) => [v, v]);
    case "status":
      return [["alive", "Alive"], ["deceased", "Deceased"]];
    default:
      return [];
  }
}
function canEditInline() {
  return ["root", "admin"].includes(getCurrentRole());
}
let pendingEdits = 0;
function syncEditButton() {
  const btn = document.getElementById("editModeBtn");
  if (!btn) return;
  const editing = document.querySelector(".container").hasAttribute("data-edit");
  btn.setAttribute("aria-pressed", String(editing));
  btn.classList.toggle("active", editing);
  btn.querySelector("i").className = `fas ${editing ? "fa-check" : "fa-pen-to-square"}`;
  btn.querySelector(".btn-label").textContent = editing ? pendingEdits ? `Done (${pendingEdits})` : "Done" : "Quick edit";
}
function setEditMode(on2) {
  const container = document.querySelector(".container");
  const enabled = on2 && canEditInline();
  const wasEditing = container.hasAttribute("data-edit");
  container.toggleAttribute("data-edit", enabled);
  if (!enabled) closeChipMenu();
  if (enabled && !wasEditing) {
    ["dataPanel", "filterPanel"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.hidden = true;
    });
    ["dataBtn", "searchToggleBtn"].forEach((id) => {
      var _a2;
      return (_a2 = document.getElementById(id)) == null ? void 0 : _a2.setAttribute("aria-expanded", "false");
    });
    if (currentView !== "tree") setView("tree");
  }
  document.querySelectorAll(".view-toggle, .search-toggle, #dataMenu").forEach((el) => {
    el.inert = enabled;
  });
  if (wasEditing && !enabled && pendingEdits > 0 && canEditInline()) {
    pendingEdits = 0;
    uploadDataToServer();
  }
  syncEditButton();
}
function closeChipMenu() {
  const menu2 = document.getElementById("chipMenu");
  if (menu2) menu2.hidden = true;
}
function openChipMenu(chip2) {
  var _a2;
  const field2 = chip2.dataset.field;
  const path = (_a2 = chip2.closest(".member-card")) == null ? void 0 : _a2.dataset.path;
  const options = inlineEditOptions(field2);
  if (!path || !options.length) return;
  let menu2 = document.getElementById("chipMenu");
  if (!menu2) {
    menu2 = document.createElement("div");
    menu2.id = "chipMenu";
    menu2.className = "chip-menu";
    menu2.setAttribute("role", "menu");
    document.body.appendChild(menu2);
  }
  menu2.innerHTML = options.map(([value2, label]) => `<button type="button" role="menuitemradio" aria-checked="${value2 === chip2.dataset.value}" class="chip-menu-item${value2 === chip2.dataset.value ? " current" : ""}" data-value="${value2}">${label}</button>`).join("");
  menu2.onclick = (e) => {
    const item = e.target.closest(".chip-menu-item");
    if (!item) return;
    closeChipMenu();
    if (item.dataset.value !== chip2.dataset.value) applyInlineChange(path, field2, item.dataset.value);
  };
  menu2.hidden = false;
  const rect = chip2.getBoundingClientRect();
  const height = menu2.offsetHeight;
  const below = rect.bottom + 6 + height <= window.innerHeight;
  menu2.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - menu2.offsetWidth - 8))}px`;
  menu2.style.top = `${below ? rect.bottom + 6 : rect.top - height - 6}px`;
}
async function applyInlineChange(path, field2, value2) {
  invalidateRelationIndex();
  const member = getByPath(path);
  if (!member) return;
  const was = { ...member };
  if (field2 === "status") {
    if (value2 === "alive" && member.dod && !await ask("Clear death date?")) return;
    if (value2 === "alive") delete member.dod;
  }
  member[field2] = value2;
  const oldNode = document.querySelector(`.member-node[data-path="${path}"]`);
  if (oldNode) oldNode.replaceWith(renderMember(member, null, path));
  updateStats();
  pendingEdits++;
  uploadDataToServer();
  syncEditButton();
  note("Changed", { undo: () => {
    var _a2;
    const now = (_a2 = getRelationIndex().bySerial.get(was.serial)) == null ? void 0 : _a2.member;
    if (!now) return;
    for (const k of [field2, "dod"]) if (k in was) now[k] = was[k];
    else if (k === field2) delete now[k];
    redraw();
    uploadDataToServer();
  } });
}
function redraw() {
  invalidateRelationIndex();
  renderTree();
  if (currentView !== "tree") applyViewVisibility();
  updateStats();
}
function startNameEdit(nameEl) {
  var _a2;
  const path = (_a2 = nameEl.closest(".member-card")) == null ? void 0 : _a2.dataset.path;
  const member = path && getByPath(path);
  if (!member) return;
  const input = document.createElement("input");
  input.type = "text";
  input.className = "name-input";
  input.value = member.name || "";
  input.placeholder = "Full name";
  input.setAttribute("aria-label", "Full name");
  nameEl.replaceWith(input);
  input.focus();
  input.select();
  let done2 = false;
  const finish = (commit2) => {
    if (done2) return;
    done2 = true;
    const value2 = input.value.trim();
    if (commit2 && value2 && value2 !== (member.name || "")) applyInlineChange(path, "name", value2);
    else input.replaceWith(nameEl);
  };
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") finish(true);
    else if (e.key === "Escape") {
      e.stopPropagation();
      finish(false);
    }
  });
  input.addEventListener("blur", () => finish(true));
}
document.addEventListener("click", (e) => {
  const chip2 = e.target.closest(".chip-editable");
  const container = document.querySelector(".container");
  const nameEl = e.target.closest(".member-card:not(.linked-card) .name");
  if (nameEl && (container == null ? void 0 : container.hasAttribute("data-edit")) && canEditInline()) {
    closeChipMenu();
    startNameEdit(nameEl);
    return;
  }
  if (chip2 && !chip2.closest(".linked-card") && (container == null ? void 0 : container.hasAttribute("data-edit")) && canEditInline()) {
    e.stopPropagation();
    openChipMenu(chip2);
    return;
  }
  if (!e.target.closest("#chipMenu")) closeChipMenu();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeChipMenu();
});
window.addEventListener("scroll", closeChipMenu, true);
function markGeneration(node, path) {
  node.dataset.gen = (path.match(/children\[/g) || []).length + 1;
  node.classList.toggle("is-spouse", /spouses\[\d+\]$/.test(path));
}
function renderMember(member, parent, path, level, cardOnly = false) {
  cardBudget--;
  const node = document.createElement("div");
  node.className = "member-node";
  node.setAttribute("data-path", path);
  markGeneration(node, path);
  const card2 = document.createElement("div");
  card2.className = "member-card" + (member.gender == "Female" ? " female" : " male");
  card2.setAttribute("data-path", path);
  if (isLockedPerson(member)) card2.setAttribute("data-locked", "");
  if (member.mark) card2.dataset.mark = member.mark;
  const isDeceased = member.dod && member.dod.trim() !== "" || member.status && member.status.toLowerCase() === "deceased";
  if (isDeceased) card2.classList.add("deceased");
  const statusColor = isDeceased ? "var(--text-muted)" : "var(--success-color)";
  const showPics = true;
  const avatarHTML = member.image && showPics ? `<img data-picture="${esc(member.image)}" alt="${esc(member.name)}">
           <i class="fas fa-user" hidden></i>` : `<i class="fas fa-user"></i>`;
  const photoCount = Array.isArray(member.photos) ? member.photos.length : 0;
  const details = [
    { icon: member.gender === "Female" ? "venus" : "mars", label: "Gender", value: member.gender || "Not specified", field: "gender", raw: member.gender || "" },
    { icon: "heart", label: "Status", value: member.maritalStatus || "Not specified", field: "maritalStatus", raw: member.maritalStatus || "" },
    { icon: "pray", label: "Religion", value: member.religion || "Not specified" },
    // Alive is the default, so it only shows while editing; deceased is always shown
    { icon: isDeceased ? "dove" : "seedling", label: "Life", value: isDeceased ? "Deceased" : "Alive", field: "status", raw: isDeceased ? "deceased" : "alive", cls: isDeceased ? "" : "edit-only" }
  ];
  const session = getSession();
  if (!session) details.splice(1);
  else if (session.role === "viewer") details.splice(1, 1);
  if (formatDate(member.dob))
    details.push({ icon: "calendar-alt", label: "Born", value: formatDate(member.dob) || "Unknown" });
  if (isDeceased && formatDate(member.dod)) {
    details.push({ icon: "cross", label: "Died", value: formatDate(member.dod) });
  }
  if (member.phone)
    details.push({ icon: "phone", label: "Phone", value: member.phone, cls: "contact-field" });
  if (member.email)
    details.push({ icon: "envelope", label: "Email", value: member.email, cls: "contact-field" });
  const detailsHTML = details.map((detail) => `
        <div class="detail-item ${detail.cls || ""}${detail.field ? " chip-editable" : ""}" value="${esc(detail.value)}"${detail.field ? ` data-field="${detail.field}" data-value="${esc(detail.raw)}"` : ""}>
          <i class="fas fa-${detail.icon}"></i>
          <span>${esc(detail.value)}</span>
        </div>
      `).join("");
  const hasBranch = sectionCount(member, "spouses") > 0 || sectionCount(member, "children") > 0;
  card2.innerHTML = `
        <div class="card-header">
          <div class="avatar-container">
            <div class="avatar"${member.image && showPics || photoCount ? ` data-photos-path="${path}"` : ""}>
              ${avatarHTML}
            </div>
            ${session ? `<div class="status-indicator" style="background: ${statusColor};" title="${isDeceased ? "Deceased" : "Alive"}"></div>` : ""}
          </div>
          <div class="member-info">
            <div class="member-name">
              <span class="name${member.name ? "" : " name-empty"}">${esc(member.name)}</span>
              ${member.alternateName ? `<span class="alternate-name">(${esc(member.alternateName)})</span>` : ""}
              <span class="serial-badge">#${esc(member.serial || "N/A")}</span>
              ${meBadgeHTML(path)}
              <i class="fas fa-thumbtack pinned-star" title="Pinned"></i>
            </div>
            <div class="member-details">
              ${detailsHTML}
              ${photoCount ? `<button type="button" class="photo-chip" data-photos-path="${path}" title="View pictures"><i class="fas fa-images"></i> ${photoCount}</button>` : ""}
            </div>
            ${relativeLinksHTML(member)}
            ${member.address ? `<div class="member-address"><i class="fas fa-map-marker-alt"></i> ${esc(member.address)}</div>` : ""}
            ${member.notes ? `<div class="member-notes"><i class="fas fa-quote-left"></i> ${esc(member.notes)}</div>` : ""}
          </div>
          <div class="card-corner">
            <button type="button" class="corner-btn" onclick="openPerson('${path}')" title="Open profile" aria-label="Open profile"><i class="fas fa-id-card"></i></button>
            ${hasBranch || path !== "root" ? `<button type="button" class="corner-btn" onclick="focusOn('${path}')" title="Focus branch" aria-label="Focus branch"><i class="fas fa-bullseye"></i></button>` : ""}
            <button type="button" class="corner-btn more-btn" onclick="toggleCardTools(this)" title="More actions" aria-label="More actions" aria-expanded="false"><i class="fas fa-ellipsis"></i></button>
          </div>
          <div class="card-tools">
          <div class="branch-actions">
            ${member.serial != null ? `<button type="button" class="tool-btn pin-btn" onclick="togglePin(${member.serial})" title="Pin to top" aria-label="Pin to top"><i class="fas fa-thumbtack"></i></button>` : ""}
            ${hasBranch ? `<button type="button" class="tool-btn" onclick="setBranchExpanded('${path}', true)" title="Expand below" aria-label="Expand everything below"><i class="fas fa-angles-down"></i></button>
            <button type="button" class="tool-btn" onclick="setBranchExpanded('${path}', false)" title="Collapse below" aria-label="Collapse everything below"><i class="fas fa-angles-up"></i></button>` : ""}
          </div>
          <div class="card-actions">
            <button class="btn btn-success btn-sm" onclick="showModal('spouse', '${path}')" title="Add Spouse" aria-label="Add Spouse">
              <i class="fas fa-ring"></i><span class="btn-label">Add Spouse</span>
            </button>
            <button class="btn btn-primary btn-sm" onclick="showModal('child', '${path}')" title="Add Child" aria-label="Add Child">
              <i class="fas fa-baby"></i><span class="btn-label">Add Child</span>
            </button>
            <button class="btn btn-primary btn-sm btn-link-rel" onclick="openLinkModal('${path}')" title="Link relatives" aria-label="Link relatives">
              <i class="fas fa-people-arrows"></i><span class="btn-label">Link</span>
            </button>
            <button class="btn btn-warning btn-sm" onclick="showModal('edit', '${path}')" title="Edit" aria-label="Edit">
              <i class="fas fa-edit"></i><span class="btn-label">Edit</span>
            </button>
            ${path !== "root" ? `<button class="btn btn-danger btn-sm" onclick="deleteMember('${path}')" title="${uiRole() === "writer" ? "Ask delete" : "Delete"}" aria-label="${uiRole() === "writer" ? "Ask delete" : "Delete"}"><i class="fas fa-trash"></i><span class="btn-label">${uiRole() === "writer" ? "Ask delete" : "Delete"}</span></button>` : ""}
          </div>
          </div>
        </div>
      `;
  if (member.serial != null) {
    card2.dataset.serial = member.serial;
    if (isPinned(member.serial)) card2.classList.add("pinned");
  }
  node.appendChild(card2);
  hydratePictures(card2);
  if (cardOnly) return node;
  if (sectionCount(member, "spouses") > 0) {
    const spousesSection = createSection("spouses", path, member, "Spouses", "ring");
    node.appendChild(spousesSection);
  }
  if (sectionCount(member, "children") > 0) {
    const childrenSection = createSection("children", path, member, "Children", "users");
    node.appendChild(childrenSection);
  }
  return node;
}
function sectionCount(member, type) {
  const linked = type === "spouses" ? linkedRelatives(member, "spouse").length : linkedChildren(member).length;
  return (member[type] && member[type].length || 0) + linked;
}
function renderSectionItems(member, memberPath, type, level) {
  const items = (member[type] || []).map((item, i) => renderMember(item, member, `${memberPath}.${type}[${i}]`));
  if (type === "spouses") {
    linkedRelatives(member, "spouse").forEach((rel) => items.push(
      renderLinkedCard(memberPath, rel, `unlinkSpouse(${member.serial}, ${rel.serial})`, "Remove spouse link", type)
    ));
  } else {
    linkedChildren(member).forEach((rel) => items.push(
      renderLinkedCard(memberPath, rel, `unlinkCoParent(${rel.serial})`, "Remove parent link", type)
    ));
  }
  return items;
}
function renderLinkedCard(ownerPath, rel, unlinkCall, unlinkTitle, section) {
  var _a2;
  const card2 = renderMember(rel.member, null, rel.path, 0, true).querySelector(".member-card");
  const fakePath = `${ownerPath}~link${rel.serial}`;
  card2.dataset.path = fakePath;
  card2.dataset.linkedPath = rel.path;
  card2.classList.add("linked-card");
  (_a2 = card2.querySelector(".branch-actions")) == null ? void 0 : _a2.remove();
  card2.querySelector(".card-actions").innerHTML = `
    <button class="btn btn-primary btn-sm btn-link-rel" onclick="navigateToPath('${rel.path}')" title="Open own family" aria-label="Open own family">
      <i class="fas fa-arrow-up-right-from-square"></i></button>
    <button class="btn btn-warning btn-sm btn-link-rel" onclick="${unlinkCall}" title="${unlinkTitle}" aria-label="${unlinkTitle}">
      <i class="fas fa-link-slash"></i></button>`;
  const otherParentRow = card2.querySelector(".other-parent");
  if (otherParentRow) {
    const real = safeGetByPath(rel.path.replace(/\.(children|spouses)\[\d+\]$/, ""));
    if (real && real.serial != null && canSee()) {
      otherParentRow.querySelector(".link-label").textContent = "Parent";
      const chip2 = otherParentRow.querySelector(".link-chip");
      chip2.dataset.serial = real.serial;
      chip2.textContent = real.name || "Unnamed";
    } else otherParentRow.remove();
  }
  card2.querySelector(".member-name").insertAdjacentHTML(
    "beforeend",
    '<span class="linked-badge" title="Other branch"><i class="fas fa-link"></i> linked</span>'
  );
  const node = document.createElement("div");
  node.className = "member-node linked-node";
  node.dataset.path = fakePath;
  markGeneration(node, `${ownerPath}.${section}[0]`);
  node.appendChild(card2);
  return node;
}
async function unlinkCoParent(childSerial) {
  if (!await ask("Remove parent link?", "Remove")) return;
  const hit = getRelationIndex().bySerial.get(childSerial);
  if (!hit) return;
  delete hit.member.coParent;
  invalidateRelationIndex();
  renderTree();
  if (currentView !== "tree") applyViewVisibility();
  updateStats();
  uploadDataToServer();
}
async function unlinkSpouse(a, b) {
  if (!await ask("Remove spouse link?", "Remove")) return;
  const link = directLinks(a).find((l) => l.type === "spouse" && l.other === b);
  if (!link) return;
  const holder = getRelationIndex().bySerial.get(link.owner).member;
  const target = link.owner === a ? b : a;
  holder.links = (holder.links || []).filter((l) => !(l.type === "spouse" && l.serial === target));
  if (!holder.links.length) delete holder.links;
  invalidateRelationIndex();
  renderTree();
  if (currentView !== "tree") applyViewVisibility();
  updateStats();
  uploadDataToServer();
}
function createSection(type, path, member, title, icon2, level) {
  const section = document.createElement("div");
  section.className = "tree-connections";
  const sectionPath = `${path}.${type}`;
  const isExp = isExpanded(sectionPath);
  const sectionHeader = document.createElement("div");
  sectionHeader.className = "section-header";
  sectionHeader.innerHTML = `
        <button type="button" class="toggle-btn ${isExp ? "expanded" : ""}" aria-expanded="${isExp}" aria-label="Toggle ${title}">
          <i class="fas fa-chevron-right"></i>
        </button>
        <i class="fas fa-${icon2}"></i>
        <span class="section-title" mValue="${sectionCount(member, type)}">${title}</span>
        <span class="section-count">${sectionCount(member, type)}</span>
        <span class="section-of">${esc(member.name || "")}</span>
      `;
  sectionHeader.onclick = () => toggleSection(sectionPath);
  const sectionContent = document.createElement("div");
  sectionContent.className = `section-content ${isExp ? "expanded" : "collapsed"}`;
  sectionContent.id = `section-${sectionPath.replace(/[\[\].]/g, "-")}`;
  if (isExp) {
    const build = () => renderSectionItems(member, path, type);
    if (cardBudget > 0 || builtBranches.has(sectionPath)) build().forEach((el) => sectionContent.appendChild(el));
    else {
      sectionContent.style.minHeight = (member[type] || []).reduce((n, c) => n + 1 + branchSize(c), 0) * 220 + "px";
      laterBranches.set(sectionContent, { path: sectionPath, build });
      branchWatcher.observe(sectionContent);
    }
  }
  section.appendChild(sectionHeader);
  section.appendChild(sectionContent);
  return section;
}
function toggleSection(sectionPath) {
  const isCurrentlyExpanded = isExpanded(sectionPath);
  expandState[sectionPath] = !isCurrentlyExpanded;
  const sectionContentId = `section-${sectionPath.replace(/[\[\].]/g, "-")}`;
  const sectionContent = document.getElementById(sectionContentId);
  const toggleBtn = sectionContent.parentElement.querySelector(".toggle-btn");
  const treeConnections = toggleBtn.parentElement;
  if (!isCurrentlyExpanded) {
    toggleBtn.classList.add("expanded");
    toggleBtn.setAttribute("aria-expanded", "true");
    treeConnections.classList.add("expanded");
    sectionContent.className = "section-content expanded";
    const pathParts = sectionPath.split(".");
    const type = pathParts[pathParts.length - 1];
    const memberPath = pathParts.slice(0, -1).join(".");
    const member = getByPath(memberPath);
    dropBranch(sectionContent);
    sectionContent.innerHTML = "";
    cardBudget = 20;
    renderSectionItems(member, memberPath, type, pathParts.length - 1).forEach((el) => sectionContent.appendChild(el));
  } else {
    toggleBtn.classList.remove("expanded");
    toggleBtn.setAttribute("aria-expanded", "false");
    treeConnections.classList.remove("expanded");
    sectionContent.className = "section-content collapsed";
    dropBranch(sectionContent);
    const onEnd = () => {
      sectionContent.removeEventListener("transitionend", onEnd);
      if (sectionContent.classList.contains("collapsed")) {
        sectionContent.innerHTML = "";
      }
    };
    sectionContent.addEventListener("transitionend", onEnd);
  }
  treeShows = treeKey();
}
function isExpanded(path) {
  return expandState[path] !== false;
}
function expandAll() {
  builtBranches.clear();
  expandState = {};
  renderTree();
  if (currentView === "diagram") renderDiagramView();
}
const initialTree = () => effective("startTree") === "expanded" ? expandAll() : collapseAll();
function collapseAll() {
  function setAllCollapsed(obj, currentPath) {
    if (!obj) return;
    if (sectionCount(obj, "spouses") > 0) {
      expandState[currentPath + ".spouses"] = false;
      (obj.spouses || []).forEach((spouse, i) => {
        setAllCollapsed(spouse, currentPath + `.spouses[${i}]`);
      });
    }
    if (sectionCount(obj, "children") > 0) {
      expandState[currentPath + ".children"] = false;
      (obj.children || []).forEach((child, i) => {
        setAllCollapsed(child, currentPath + `.children[${i}]`);
      });
    }
  }
  setAllCollapsed(data.rootPerson, "root");
  builtBranches.clear();
  renderTree();
  if (currentView === "diagram") renderDiagramView();
}
function setModalTab(name) {
  document.querySelectorAll(".modal-tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
  document.querySelectorAll(".form-panel").forEach((p) => p.classList.toggle("active", p.dataset.panel === name));
}
function syncModalPreview() {
  var _a2;
  const form = document.getElementById("memberForm");
  const avatar = document.getElementById("modalAvatar");
  const name = form.elements.name.value.trim();
  if (modalPics.image) {
    if (((_a2 = avatar.querySelector("img")) == null ? void 0 : _a2.dataset.picture) !== modalPics.image) {
      avatar.innerHTML = `<img class="modal-pic" data-picture="${esc(modalPics.image)}" alt="">`;
      hydratePictures(avatar);
    }
  } else {
    avatar.textContent = name ? name.charAt(0).toUpperCase() : "";
    if (!name) avatar.innerHTML = '<i class="fas fa-user"></i>';
  }
  avatar.classList.toggle("female", form.elements.gender.value === "Female");
}
(function setupModalForm() {
  const form = document.getElementById("memberForm");
  document.querySelector(".modal-tabs").addEventListener("click", (e) => {
    const tab = e.target.closest(".modal-tab");
    if (tab) setModalTab(tab.dataset.tab);
  });
  form.addEventListener("input", syncModalPreview);
  form.addEventListener("change", syncModalPreview);
  form.addEventListener("invalid", () => {
    if (form.dataset.source !== "existing") setModalTab("basics");
  }, true);
  document.getElementById("modal").addEventListener("mousedown", (e) => {
    if (e.target.id === "modal") closeModal();
  });
})();
function prepareCoParent(type, path) {
  const group2 = document.getElementById("coParentGroup");
  const select = document.getElementById("coParentSelect");
  let owner2 = null;
  if (type === "child") owner2 = safeGetByPath(path);
  else if (type === "edit" && /\.children\[\d+\]$/.test(path)) owner2 = safeGetByPath(path.replace(/\.children\[\d+\]$/, ""));
  const spouses = owner2 ? linkedRelatives(owner2, "spouse") : [];
  select.innerHTML = '<option value="">Not recorded</option>' + spouses.map((s) => `<option value="${s.serial}">${esc(s.name || "Unnamed")} #${s.serial}</option>`).join("");
  group2.hidden = !spouses.length;
  if (type === "child" && spouses.length === 1) select.value = String(spouses[0].serial);
}
function showModal(type, path) {
  const modal = document.getElementById("modal");
  const form = document.getElementById("memberForm");
  const title = document.getElementById("modalTitle");
  const subtitle = document.getElementById("modalSubtitle");
  form.reset();
  document.getElementById("markGroup").hidden = !["admin", "root"].includes(uiRole());
  prepareCoParent(type, path);
  modalPics = { image: "", photos: [] };
  let member = {};
  if (type === "edit") {
    member = safeGetByPath(path);
    if (!member) return;
    const first = startingTree && !member.name;
    title.textContent = first ? "Add first person" : "Edit Family Member";
    subtitle.textContent = first ? "Start the tree" : member.name || "";
    const addressLabel = document.getElementById("addressLabel");
    if (addressLabel) addressLabel.textContent = "Address";
    Object.keys(member).forEach((key) => {
      const input = form.querySelector(`[name="${key}"]`);
      if (["gender", "status", "maritalStatus"].includes(key))
        form.querySelector(`[value="${member[key]}"]`).checked = true;
      else if (input && member[key] !== null && member[key] !== void 0)
        input.value = member[key];
    });
  } else {
    title.textContent = type === "spouse" ? "Add Spouse" : "Add Child";
    subtitle.textContent = "";
    const relative = getByPath(path);
    const addressLabel = document.getElementById("addressLabel");
    if (relative && relative.address) {
      form.querySelector('[name="address"]').value = relative.address;
      if (addressLabel) addressLabel.textContent = `Address (same as ${relative.name || "relative"})`;
    } else if (addressLabel) {
      addressLabel.textContent = "Address";
    }
  }
  modalPics = { image: typeof member.image === "string" ? member.image : "", photos: Array.isArray(member.photos) ? [...member.photos] : [] };
  form.elements.image.value = modalPics.image;
  renderModalPics();
  if (member.dod) {
    const deceased = form.querySelector('[name="status"][value="deceased"]');
    if (deceased) deceased.checked = true;
  }
  form.dataset.type = type;
  form.dataset.path = path;
  setModalTab("basics");
  prepareSpouseSource(type, path);
  syncModalPreview();
  unchanged = keeper(form, () => modalPics);
  modal.classList.add("show");
  requestAnimationFrame(() => {
    const firstInput = form.querySelector('input[name="name"]');
    if (firstInput) firstInput.focus();
  });
}
let unchanged = null;
async function closeModal() {
  if (unchanged && !await unchanged()) return;
  hideModal();
}
function hideModal() {
  var _a2;
  unchanged = null;
  if (startingTree && !((_a2 = data == null ? void 0 : data.rootPerson) == null ? void 0 : _a2.name)) {
    startingTree = false;
    reload();
    return;
  }
  document.getElementById("memberForm").dataset.dupOk = "";
  document.getElementById("modal").classList.remove("show");
}
function setSpouseSource(mode) {
  const form = document.getElementById("memberForm");
  const existing = mode === "existing";
  form.dataset.source = mode;
  document.getElementById("spouseSource").querySelectorAll("input").forEach((i) => {
    i.checked = i.value === mode;
  });
  document.querySelector(".modal-tabs").hidden = existing;
  document.querySelectorAll(".form-panel").forEach((p) => p.classList.remove("active"));
  if (existing) document.querySelector('.form-panel[data-panel="existing"]').classList.add("active");
  else setModalTab("basics");
  form.elements.name.required = !existing;
  document.getElementById("memberSaveLabel").textContent = existing ? "Link spouse" : "Save member";
  if (existing) document.getElementById("existingSpouse").focus();
}
function prepareSpouseSource(type, path) {
  const isSpouse = type === "spouse";
  document.getElementById("spouseSource").hidden = !isSpouse;
  if (!isSpouse) {
    setSpouseSource("new");
    return;
  }
  const self2 = getByPath(path);
  const role = getCurrentRole();
  document.getElementById("existingSpousePeople").innerHTML = [...getRelationIndex().bySerial.values()].filter((r) => r.member !== self2 && canSee(r.member, role)).map((r) => `<option value="${esc(`${r.member.name || "Unnamed"} #${r.member.serial}`)}"></option>`).join("");
  document.getElementById("existingSpouse").value = "";
  setSpouseSource("new");
}
function addExistingSpouse(path) {
  const me = getByPath(path);
  const input = document.getElementById("existingSpouse");
  const match = input.value.match(/#(\d+)\s*$/);
  const other = match && getRelationIndex().bySerial.get(+match[1]);
  const complain = (msg) => {
    input.setCustomValidity(msg);
    input.reportValidity();
    input.setCustomValidity("");
  };
  if (!me || me.serial == null) return complain("This member has no serial number yet");
  if (!other || other.member === me) return complain("Pick someone from the list");
  getRelationIndex();
  const alreadyLinked = directLinks(me.serial).some((l) => l.type === "spouse" && l.other === other.member.serial);
  const alreadyNested = (me.spouses || []).includes(other.member) || (other.member.spouses || []).includes(me);
  if (alreadyLinked || alreadyNested) return complain("They are already recorded as spouses");
  me.links = me.links || [];
  me.links.push({ type: "spouse", serial: other.member.serial });
  invalidateRelationIndex();
  hideModal();
  renderTree();
  if (currentView !== "tree") applyViewVisibility();
  updateStats();
  uploadDataToServer();
}
function findSameName(name, dob) {
  const fold2 = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  const want = fold2(name);
  if (want.length < 3) return [];
  return collectMembers().filter((m) => {
    const have = fold2(m.name);
    return have === want || dob && m.dob === dob && withinEdits(want, have, 2);
  }).slice(0, 4);
}
function linkExistingSpouse(path, serial) {
  const me = getByPath(path);
  if (!me || me.serial == null) return;
  const already = directLinks(me.serial).some((l) => l.type === "spouse" && l.other === serial);
  if (!already) {
    me.links = me.links || [];
    me.links.push({ type: "spouse", serial });
  }
  invalidateRelationIndex();
  hideModal();
  renderTree();
  if (currentView !== "tree") applyViewVisibility();
  updateStats();
  uploadDataToServer();
}
document.getElementById("spouseSource").addEventListener("change", (e) => {
  if (e.target.name === "spouseSource") setSpouseSource(e.target.value);
});
document.getElementById("memberForm").addEventListener("submit", function(e) {
  e.preventDefault();
  if (this.dataset.type === "spouse" && this.dataset.source === "existing") {
    addExistingSpouse(this.dataset.path);
    return;
  }
  if ((this.dataset.type === "spouse" || this.dataset.type === "child") && !this.dataset.dupOk) {
    const typed = this.elements.name.value;
    const matches = findSameName(typed, this.elements.dob.value);
    if (matches.length) {
      const form = this;
      askDuplicate(this.dataset.type, typed.trim(), matches).then((choice) => {
        if (choice === "new") {
          form.dataset.dupOk = "1";
          form.requestSubmit();
        } else if (choice && choice.use != null) linkExistingSpouse(form.dataset.path, choice.use);
      });
      return;
    }
  }
  delete this.dataset.dupOk;
  const formData = new FormData(this);
  const memberData = {};
  for (let [key, value2] of formData.entries()) {
    if (value2.trim()) {
      memberData[key] = value2.trim();
    }
  }
  if (!memberData.name) return note("Name needed");
  const today = (/* @__PURE__ */ new Date()).toLocaleDateString("en-CA");
  if (memberData.dob > today || memberData.dod > today) return note("Future date");
  if (memberData.dob && memberData.dod && memberData.dod < memberData.dob) return note("Death before birth");
  const type = this.dataset.type;
  const path = this.dataset.path;
  if (modalPics.image) memberData.image = modalPics.image;
  else delete memberData.image;
  if (modalPics.photos.length) memberData.photos = [...modalPics.photos];
  if (memberData.coParent) memberData.coParent = +memberData.coParent;
  let rebuildForCoParent = !!memberData.coParent;
  if (type === "edit") {
    const member = getByPath(path);
    rebuildForCoParent = rebuildForCoParent || member.coParent != null;
    Object.assign(member, memberData);
    if (!memberData.image) delete member.image;
    if (!memberData.photos) delete member.photos;
    for (const k of ["story", "anniversary"]) if (!memberData[k]) delete member[k];
    if (!memberData.mark && !document.getElementById("markGroup").hidden) delete member.mark;
    if (!memberData.coParent && !document.getElementById("coParentGroup").hidden) delete member.coParent;
    const memberCard = document.querySelector(`[data-path="${path}"]`);
    if (memberCard) memberCard.parentNode.replaceChild(renderMember(member, null, path), memberCard);
  } else {
    memberData.serial = getNextSerial(data.rootPerson) + 1;
    memberData.spouses = [];
    memberData.children = [];
    const parent = getByPath(path);
    if (type === "spouse") {
      parent.spouses = parent.spouses || [];
      parent.spouses.push(memberData);
      const spousesPath = `${path}.spouses`;
      if (isExpanded(spousesPath)) {
        const sectionContentId = `section-${spousesPath.replace(/[\[\].]/g, "-")}`;
        const sectionContent = document.getElementById(sectionContentId);
        if (laterBranches.has(sectionContent)) fillBranch(sectionContent);
        else if (sectionContent) {
          const newIndex = parent.spouses.length - 1;
          const newSpouse = renderMember(memberData, parent, `${path}.spouses[${newIndex}]`, path.split(".").length);
          sectionContent.appendChild(newSpouse);
        } else {
          const spousesSection = createSection("spouses", spousesPath, parent, "Spouses", "users", path.split(".").length);
          document.querySelector(`.member-node[data-path="${path}"]`).appendChild(spousesSection);
        }
      }
    } else if (type === "child") {
      parent.children = parent.children || [];
      parent.children.push(memberData);
      const childrenPath = `${path}.children`;
      if (isExpanded(childrenPath)) {
        const sectionContentId = `section-${childrenPath.replace(/[\[\].]/g, "-")}`;
        const sectionContent = document.getElementById(sectionContentId);
        if (laterBranches.has(sectionContent)) fillBranch(sectionContent);
        else if (sectionContent) {
          const newIndex = parent.children.length - 1;
          const newChild = renderMember(memberData, parent, `${path}.children[${newIndex}]`, path.split(".").length);
          sectionContent.appendChild(newChild);
        } else {
          const childrenSection = createSection("children", childrenPath, parent, "Children", "users", path.split(".").length);
          document.querySelector(`.member-node[data-path="${path}"]`).appendChild(childrenSection);
        }
      }
    }
    const parentCard = document.querySelector(`[data-path="${path}"]`);
    if (parentCard) {
      const sectionHeaders = parentCard.querySelectorAll(".section-title");
      sectionHeaders.forEach((header) => {
        const text2 = header.textContent;
        if (type === "spouse" && text2.includes("Spouses")) {
          header.textContent = `Spouses`;
          header.setAttribute("mValue", sectionCount(parent, "spouses"));
          const count = header.parentElement.querySelector(".section-count");
          if (count) count.textContent = sectionCount(parent, "spouses");
        } else if (type === "child" && text2.includes("Children")) {
          header.textContent = `Children`;
          header.setAttribute("mValue", parent.children.length);
          const count = header.parentElement.querySelector(".section-count");
          if (count) count.textContent = parent.children.length;
        }
      });
    }
  }
  invalidateRelationIndex();
  hideModal();
  if (rebuildForCoParent) renderTree();
  updateStats();
  uploadDataToServer();
});
function bulkAddPeople(parentPath, people) {
  const parent = getByPath(parentPath);
  let next2 = getNextSerial(data.rootPerson);
  let added = 0;
  const stamp = (n) => {
    n.serial = ++next2;
    added++;
    delete n.asSpouse;
    n.spouses = (n.spouses || []).map(stamp);
    n.children = (n.children || []).map(stamp);
    return n;
  };
  people.forEach((n) => {
    const asSpouse = n.asSpouse;
    stamp(n);
    if (asSpouse) {
      parent.spouses = parent.spouses || [];
      parent.spouses.push(n);
      if (!parent.maritalStatus || parent.maritalStatus === "Single") parent.maritalStatus = "Married";
    } else {
      parent.children = parent.children || [];
      parent.children.push(n);
    }
  });
  expandState[`${parentPath}.children`] = true;
  expandState[`${parentPath}.spouses`] = true;
  invalidateRelationIndex();
  renderTree();
  updateStats();
  const clashes2 = sync.conflicts().length;
  return uploadDataToServer().then(() => ({ added, state: sync.conflicts().length > clashes2 ? "Not saved" : sync.pending() ? "Unsent" : "" }));
}
let serverDate = 0;
let saving = Promise.resolve();
const syncKey = () => {
  var _a2, _b2;
  return `fam_outbox:${currentFamily()}:${(_a2 = getSession()) == null ? void 0 : _a2.role}:${(_b2 = getSession()) == null ? void 0 : _b2.label}`;
};
const sync = createSync({
  key: syncKey,
  writer: () => uiRole() === "writer",
  data: () => data,
  post: async (body2) => {
    const res = await serverFetch(familyPath() + "/changes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body2) });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  },
  fetch: async (since2) => {
    const res = await serverFetch(familyPath() + "?since=" + since2);
    if (res.status !== 200) return null;
    const doc = await res.json();
    return (doc == null ? void 0 : doc.rootPerson) ? doc : null;
  },
  show: (doc) => {
    data = doc;
    serverDate = doc.date || 0;
    storeJsonLocally(doc);
    setFamilyDoc(data);
    invalidateRelationIndex();
    renderTree();
    if (currentView !== "tree") applyViewVisibility();
    updateStats();
    document.querySelector("#lastUpdated").textContent = GetDisplayTime(data.date ?? 0);
  },
  idle: () => !holding() && !document.querySelector(".modal.show, .auth-overlay, .chip-menu:not([hidden]), .ui-pop, .movie, .container[data-edit]"),
  state: (pending2, conflicts) => {
    const chip2 = document.getElementById("syncChip");
    chip2.hidden = !pending2 && !conflicts.length;
    chip2.title = conflicts.length ? "Resolve clashes" : "Send changes";
    chip2.querySelector("span").textContent = conflicts.length ? `Conflicts ${conflicts.length}` : `Unsent ${pending2}`;
    if (conflicts.length > clashes && !document.querySelector(".modal.show, .auth-overlay")) setTimeout(showConflicts, 0);
    clashes = conflicts.length;
  },
  queued: () => note("Sent to admin")
});
let clashes = 0;
const showConflicts = () => openConflicts({ list: sync.conflicts, resolve: sync.resolve });
document.getElementById("syncChip").addEventListener("click", () => sync.conflicts().length ? showConflicts() : sync.flush());
function catchUp() {
  if (canWrite() && (data == null ? void 0 : data.rootPerson) && bootDone && !document.hidden) sync.refresh(serverDate);
}
setInterval(catchUp, 2e4);
document.addEventListener("visibilitychange", catchUp);
window.addEventListener("online", catchUp);
window.addEventListener("beforeunload", (e) => {
  if (sync.unsaved()) e.preventDefault();
});
function uploadDataToServer(whole) {
  if (!canWrite()) return saving;
  commit();
  if (!whole && !startingTree) return sync.capture();
  startingTree = false;
  data.date = (/* @__PURE__ */ new Date()).getTime();
  document.querySelector("#lastUpdated").textContent = GetDisplayTime(data.date);
  const sent = data.date;
  const jsonStr = JSON.stringify(data, null, 2);
  saving = saving.then(async () => {
    const response = await serverFetch(familyPath() + "?base=" + serverDate, { method: "POST", headers: { "Content-Type": "application/json" }, body: jsonStr });
    if (response.status === 409) {
      localStorage.removeItem(localKey());
      note("Changed, reloading");
      setTimeout(() => reload(), 1500);
      return new Promise(() => {
      });
    }
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || response.statusText);
    serverDate = sent;
    localStorage.setItem(localKey(), jsonStr);
    localStorage.removeItem(oldKey());
    sync.reset(JSON.parse(jsonStr));
  }).catch((error) => note("Save failed: " + error.message));
  return saving;
}
async function deleteMember(path) {
  if (uiRole() === "writer") {
    if (await ask("Ask admin delete?", "Ask")) sync.capture([{ op: "delete", serial: getByPath(path).serial }]);
    return;
  }
  invalidateRelationIndex();
  if (!await ask("Delete whole branch?", "Delete")) {
    return;
  }
  commit();
  const before = JSON.stringify(data), opened = { ...expandState };
  const pathParts = path.split(".");
  const lastPart = pathParts.pop();
  const parentPath = pathParts.join(".");
  const parent = getByPath(parentPath);
  const match = lastPart.match(/(\w+)\[(\d+)\]/);
  if (match) {
    const arrayName = match[1];
    const index2 = parseInt(match[2]);
    if (parent && parent[arrayName]) {
      parent[arrayName].splice(index2, 1);
      const prefix = `${parentPath}.${arrayName}[`;
      const shifted = {};
      Object.keys(expandState).forEach((key) => {
        const hit = key.startsWith(prefix) && key.slice(prefix.length).match(/^(\d+)\](.*)$/);
        if (!hit) {
          shifted[key] = expandState[key];
          return;
        }
        const i = +hit[1];
        if (i === index2) return;
        shifted[`${prefix}${i > index2 ? i - 1 : i}]${hit[2]}`] = expandState[key];
      });
      expandState = shifted;
    }
  }
  redraw();
  note("Deleted", {
    undo: () => {
      data = JSON.parse(before);
      expandState = opened;
      setFamilyDoc(data);
      redraw();
    },
    done: () => uploadDataToServer()
  });
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) commit();
});
window.addEventListener("pagehide", commit);
function getByPath(path) {
  if (path === "root") return data.rootPerson;
  let obj = data.rootPerson;
  const regex = /(\w+)\[(\d+)\]/g;
  let match;
  while ((match = regex.exec(path)) !== null) {
    const arrayName = match[1];
    const index2 = parseInt(match[2]);
    obj = obj[arrayName][index2];
  }
  return obj;
}
function getNextSerial(obj, max = 0) {
  if (!obj) return max;
  if (obj.serial && obj.serial > max) {
    max = obj.serial;
  }
  if (obj.spouses) {
    obj.spouses.forEach((spouse) => {
      if (spouse.serial && spouse.serial > max) {
        max = spouse.serial;
      }
      if (spouse.children) {
        spouse.children.forEach((child) => {
          max = getNextSerial(child, max);
        });
      }
    });
  }
  if (obj.children) {
    obj.children.forEach((child) => {
      max = getNextSerial(child, max);
    });
  }
  return max;
}
function formatDate(dateString) {
  if (!dateString || dateString.trim() === "") return null;
  try {
    const date = new Date(dateString);
    if (!isNaN(date)) return formatYMD({ y: date.getFullYear(), m: date.getMonth() + 1, d: date.getDate() });
    return date.toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric"
    });
  } catch (e) {
    return dateString;
  }
}
async function exportJSON() {
  if (!data) {
    note("No data");
    return;
  }
  const jsonStr = JSON.stringify(data, null, 2);
  const blob = new Blob([jsonStr], { type: "application/json" });
  const url2 = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url2;
  a.download = `${data.familyName || "family_tree"}.json`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url2);
  }, 100);
}
function importJSON(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async function(e) {
    try {
      const imported = JSON.parse(e.target.result);
      if ((imported == null ? void 0 : imported.familyName) && typeof imported.rootPerson === "object" && imported.rootPerson && !Array.isArray(imported.rootPerson)) {
        if ((data == null ? void 0 : data.rootPerson) && !await ask("Replace tree?", "Replace")) return;
        data = tidy(imported);
        expandState = {};
        collapseAll();
        uploadDataToServer(true);
        console.log("Family tree imported successfully!");
      } else {
        note("Wrong file");
      }
    } catch (err) {
      note("Wrong file");
    }
  };
  reader.readAsText(file);
  event.target.value = "";
}
document.getElementById("modal").addEventListener("click", function(e) {
  if (e.target === this) {
    closeModal();
  }
});
document.addEventListener("keydown", function(e) {
  if (e.key === "Escape" && document.getElementById("modal").classList.contains("show")) {
    closeModal();
  }
});
function storeJsonLocally(data2) {
  localStorage.setItem(localKey(), JSON.stringify(data2));
}
function retrieveJsonLocally() {
  const data2 = localStorage.getItem(localKey());
  if (!data2) return null;
  return JSON.parse(data2);
}
function isUpdateRequired(data2) {
  const storedData = retrieveJsonLocally();
  if (!storedData) return false;
  return JSON.stringify(storedData) !== JSON.stringify(data2);
}
function GetDisplayTime(timeSent, includeSeconds = false, Is24Hour = false) {
  if (timeSent <= 0)
    return "--";
  let dateTimeSent = new Date(timeSent);
  let date = dateTimeSent.getDate();
  let month = dateTimeSent.getMonth();
  let day = dateTimeSent.getDay();
  let dayPart = ["Sun", "Mon", "Tue", "Wed", "Thur", "Fri", "Sat"][day];
  let fullYear = dateTimeSent.getFullYear();
  let hours = dateTimeSent.getHours();
  let hour = hours % 12;
  hour = Is24Hour ? hour ? hour : 12 : hours;
  let am_pm = Is24Hour ? hours >= 12 ? "pm" : "am" : "";
  let minutes = dateTimeSent.getMinutes();
  let seconds = dateTimeSent.getSeconds();
  let actualTime = ("00" + hour).slice(-2) + ":" + ("00" + minutes).slice(-2);
  if (includeSeconds) {
    actualTime += ":" + ("00" + seconds).slice(-2);
  }
  let timePart = Is24Hour ? actualTime + " " + am_pm : actualTime;
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  let monthName = monthNames[month];
  let dayMonthPart = ("00" + date).slice(-2) + "-" + monthName;
  let today = /* @__PURE__ */ new Date();
  let todayFullYear = today.getFullYear();
  let todayMonth = today.getMonth();
  let todayDate = today.getDate();
  let todayDay = today.getDay();
  let time = date > todayDate ? date - todayDate : todayDate - date;
  if (fullYear == todayFullYear && month == todayMonth && date == todayDate)
    return timePart;
  if (fullYear == todayFullYear && month == todayMonth && todayDate - date == 1)
    return "Y'day, " + timePart;
  if (fullYear == todayFullYear && month == todayMonth && day != todayDay && time <= 7)
    return dayMonthPart + ", " + dayPart + ", " + timePart;
  if (fullYear == todayFullYear && month == todayMonth && date == todayDate)
    return timePart;
  if (fullYear == todayFullYear)
    return dayMonthPart + ", " + timePart;
  dayMonthPart += "-" + fullYear;
  return dayMonthPart + ", " + timePart;
}
window.showModal = showModal;
window.closeModal = closeModal;
window.deleteMember = deleteMember;
window.toggleSection = toggleSection;
window.expandAll = expandAll;
window.collapseAll = collapseAll;
window.exportJSON = exportJSON;
window.setEditMode = setEditMode;
window.openLinkModal = openLinkModal;
window.unlinkSpouse = unlinkSpouse;
window.togglePin = togglePin;
window.focusOn = focusOn;
window.toggleCardTools = toggleCardTools;
window.setBranchExpanded = setBranchExpanded;
window.unlinkCoParent = unlinkCoParent;
window.closeLinkModal = closeLinkModal;
window.importJSON = importJSON;
window.navigateToPath = navigateToPath;
window.openPerson = openPerson;
window.openBulkAdd = openBulkAdd;
window.openChecks = openChecks;
window.setView = setView;
let modalPics = { image: "", photos: [] };
function setStatus(id, text2, bad) {
  const el = document.getElementById(id);
  el.textContent = text2 || "";
  el.style.color = bad ? "var(--danger-color, #b3402f)" : "";
}
function renderModalPics() {
  const pic = document.getElementById("profilePic");
  const img = pic.querySelector("img");
  const icon2 = pic.querySelector("i");
  img.removeAttribute("data-picture");
  img.removeAttribute("data-state");
  img.removeAttribute("src");
  img.hidden = !modalPics.image;
  icon2.hidden = !!modalPics.image;
  if (modalPics.image) {
    img.dataset.picture = modalPics.image;
    hydratePictures(pic);
  }
  document.getElementById("profilePicRemove").hidden = !modalPics.image;
  document.getElementById("profilePicChoose").lastChild.textContent = modalPics.image ? " Change" : " Choose";
  const grid = document.getElementById("photoGrid");
  grid.innerHTML = modalPics.photos.map((id, i) => `
    <div class="photo-cell" data-i="${i}">
      <img data-picture="${esc(id)}" alt="Picture ${i + 1}" loading="lazy">
      <div class="photo-cell-tools">
        <button type="button" class="tool-btn" data-act="profile" title="Use as profile"${id === modalPics.image ? " disabled" : ""}><i class="fas fa-user-circle"></i></button>
        <button type="button" class="tool-btn" data-act="remove" title="Remove picture"><i class="fas fa-trash"></i></button>
      </div>
    </div>`).join("") || '<p class="form-hint">No pictures yet.</p>';
  hydratePictures(grid);
  syncModalPreview();
}
(function setupPictureControls() {
  const profileInput = document.getElementById("profilePicInput");
  const photoInput = document.getElementById("photoInput");
  document.getElementById("profilePicChoose").addEventListener("click", () => profileInput.click());
  document.getElementById("profilePicRemove").addEventListener("click", () => {
    modalPics.image = "";
    form().elements.image.value = "";
    renderModalPics();
  });
  const form = () => document.getElementById("memberForm");
  profileInput.addEventListener("change", async () => {
    const file = profileInput.files[0];
    profileInput.value = "";
    if (!file) return;
    setStatus("profilePicHint", "Uploading…");
    try {
      const id = await uploadPicture(file, (sent, total) => setStatus("profilePicHint", `Uploading ${Math.round(sent / total * 100)}%`));
      modalPics.image = id;
      form().elements.image.value = id;
      if (!modalPics.photos.includes(id)) modalPics.photos.push(id);
      setStatus("profilePicHint", "");
      renderModalPics();
    } catch (e) {
      setStatus("profilePicHint", e.message, true);
    }
  });
  document.getElementById("photoAdd").addEventListener("click", () => photoInput.click());
  photoInput.addEventListener("change", async () => {
    const files = [...photoInput.files];
    photoInput.value = "";
    let done2 = 0;
    const failed = [];
    for (const file of files) {
      setStatus("photoStatus", `Uploading ${done2 + 1} of ${files.length}…`);
      try {
        const id = await uploadPicture(file, (sent, total) => setStatus("photoStatus", `Uploading ${done2 + 1} of ${files.length}… ${Math.round(sent / total * 100)}%`));
        if (!modalPics.photos.includes(id)) modalPics.photos.push(id);
      } catch (e) {
        failed.push(e.message);
      }
      done2++;
    }
    setStatus("photoStatus", failed.length ? failed.join(" · ") : "", !!failed.length);
    renderModalPics();
  });
  document.getElementById("photoGrid").addEventListener("click", (e) => {
    var _a2;
    const cell = e.target.closest(".photo-cell");
    if (!cell) return;
    const i = Number(cell.dataset.i);
    const act = (_a2 = e.target.closest("[data-act]")) == null ? void 0 : _a2.dataset.act;
    if (act === "remove") {
      const [gone] = modalPics.photos.splice(i, 1);
      if (gone === modalPics.image) {
        modalPics.image = "";
        form().elements.image.value = "";
      }
      renderModalPics();
    } else if (act === "profile") {
      modalPics.image = modalPics.photos[i];
      form().elements.image.value = modalPics.image;
      renderModalPics();
    } else openPhotoViewer(modalPics.photos, i);
  });
})();
let viewer = { list: [], i: 0, token: 0 };
function openPhotoViewer(list, i) {
  viewer = { list, i, token: 0 };
  document.getElementById("photoViewer").hidden = false;
  showViewerPhoto();
}
async function showViewerPhoto() {
  const { list, i } = viewer;
  const my = ++viewer.token;
  const img = document.getElementById("pvImg");
  const spin = document.getElementById("pvSpin");
  document.getElementById("pvCaption").textContent = `${i + 1} / ${list.length}`;
  document.getElementById("pvPrev").hidden = document.getElementById("pvNext").hidden = list.length < 2;
  img.removeAttribute("src");
  spin.hidden = false;
  pictureUrl(list[i], { thumb: true }).then((u) => {
    if (my === viewer.token && u && !img.src) img.src = u;
  }).catch(() => {
  });
  try {
    const u = await pictureUrl(list[i]);
    if (my === viewer.token) img.src = u;
  } catch (e) {
    if (my === viewer.token) document.getElementById("pvCaption").textContent = "Could not load this picture";
  }
  if (my === viewer.token) spin.hidden = true;
}
function closePhotoViewer() {
  document.getElementById("photoViewer").hidden = true;
  viewer.token++;
}
function stepViewer(d) {
  if (viewer.list.length < 2) return;
  viewer.i = (viewer.i + d + viewer.list.length) % viewer.list.length;
  showViewerPhoto();
}
document.getElementById("pvClose").addEventListener("click", closePhotoViewer);
document.getElementById("pvPrev").addEventListener("click", () => stepViewer(-1));
document.getElementById("pvNext").addEventListener("click", () => stepViewer(1));
document.getElementById("photoViewer").addEventListener("click", (e) => {
  if (e.target.id === "photoViewer") closePhotoViewer();
});
document.addEventListener("keydown", (e) => {
  if (document.getElementById("photoViewer").hidden) return;
  if (e.key === "Escape") {
    e.stopPropagation();
    closePhotoViewer();
  } else if (e.key === "ArrowLeft") stepViewer(-1);
  else if (e.key === "ArrowRight") stepViewer(1);
}, true);
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-photos-path]");
  if (!t) return;
  const m = safeGetByPath(t.dataset.photosPath);
  if (!m) return;
  const list = [...new Set([m.image, ...Array.isArray(m.photos) ? m.photos : []].filter(isPictureId))];
  if (list.length) openPhotoViewer(list, 0);
  else if (/^https?:\/\//i.test(m.image || "")) window.open(m.image, "_blank", "noopener");
});
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/family".replace(/\/?$/, "/") + "sw.js").catch(() => {
});
