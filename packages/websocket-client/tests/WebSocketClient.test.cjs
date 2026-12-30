const { WebSocketClient } = require("../src/WebSocketClient.ts");

class FakeSocket {
  static OPEN = 1;
  static instances = [];

  constructor(url) {
    this.url = url;
    this.readyState = 0;
    this.send = jest.fn();
    FakeSocket.instances.push(this);
  }

  open() {
    this.readyState = FakeSocket.OPEN;
    this.onopen();
  }

  receive(payload) {
    this.onmessage({ data: payload });
  }

  close(code = 1006, reason = "synthetic disconnect") {
    this.readyState = 3;
    this.onclose({ code, reason });
  }

  fail() {
    this.onerror(new Error("synthetic socket failure"));
  }
}

describe("WebSocketClient (offline transport)", () => {
  const originalSocket = global.WebSocket;
  let client;
  const socket = () => FakeSocket.instances.at(-1);
  const open = async () => {
    const connected = client.connect();
    socket().open();
    await connected;
  };

  beforeEach(() => {
    jest.useFakeTimers();
    FakeSocket.instances = [];
    global.WebSocket = FakeSocket;
    client = new WebSocketClient("ws://example.invalid/socket", {
      reconnectInterval: 100,
      heartbeatInterval: 1000,
      maxReconnectAttempts: 2,
    });
  });

  afterEach(() => {
    client.disconnect();
    jest.clearAllTimers();
    jest.useRealTimers();
    global.WebSocket = originalSocket;
  });

  test("uses a single encoded authentication parameter and preserves existing query parameters", async () => {
    client = new WebSocketClient(
      "ws://example.invalid/socket?region=test&token=old",
      {
        token: "a&b=# +",
      }
    );
    await open();
    const url = new URL(socket().url);
    expect(url.searchParams.get("region")).toBe("test");
    expect(url.searchParams.getAll("token")).toEqual(["a&b=# +"]);
  });

  test("sends exact protocol messages and rejects sends before connection", async () => {
    await expect(client.subscribe("gpu")).rejects.toThrow(
      "WebSocket is not connected"
    );
    await open();
    expect(client.isConnected()).toBe(true);
    await client.subscribe("gpu");
    await client.unsubscribe("gpu");
    await client.query("status");
    await client.command("synthetic", { id: 7 });
    client.ping();
    expect(socket().send.mock.calls.map(([data]) => JSON.parse(data))).toEqual([
      { type: "subscribe", payload: { channel: "gpu" } },
      { type: "unsubscribe", payload: { channel: "gpu" } },
      { type: "query", payload: { target: "status" } },
      { type: "command", payload: { command: "synthetic", params: { id: 7 } } },
      { type: "ping" },
    ]);
  });

  test("dispatches handshake, generic and typed events, responses and parse errors", async () => {
    const connected = jest.fn();
    const connection = jest.fn();
    const generic = jest.fn();
    const gpu = jest.fn();
    const response = jest.fn();
    const error = jest.fn();
    client
      .on("connected", connected)
      .on("response", response)
      .onConnection(connection)
      .onEvent(generic)
      .onGPUMetrics(gpu)
      .onError(error);
    await open();
    const info = {
      sessionId: "S1",
      status: "connected",
      version: "test",
      features: [],
    };
    const event = {
      type: "gpu_metrics",
      source: "fixture",
      timestamp: "2026-01-01T00:00:00Z",
      data: { busy: false },
    };
    socket().receive(
      JSON.stringify({ type: "connection", sessionId: "S1", payload: info })
    );
    socket().receive(JSON.stringify({ type: "event", payload: event }));
    socket().receive(
      JSON.stringify({ type: "response", payload: { ok: true } })
    );
    socket().receive(
      JSON.stringify({ type: "error", payload: { message: "fixture error" } })
    );
    socket().receive("{malformed");
    expect(connection).toHaveBeenCalledWith(true);
    expect(connected).toHaveBeenCalledWith(info);
    expect(client.getSessionId()).toBe("S1");
    expect(client.getConnectionInfo()).toEqual(info);
    expect(generic).toHaveBeenCalledWith(event);
    expect(gpu).toHaveBeenCalledWith(event);
    expect(response).toHaveBeenCalledWith({ ok: true });
    expect(error.mock.calls[0][0].message).toBe("fixture error");
    expect(error.mock.calls[1][0]).toBeInstanceOf(SyntaxError);
    client.disconnect();
    expect(connection).toHaveBeenLastCalledWith(false);
    expect(client.getSessionId()).toBeNull();
    expect(client.getConnectionInfo()).toBeNull();
  });

  test("runs heartbeat only on an open transport and stops on manual disconnect", async () => {
    await open();
    const first = socket();
    jest.advanceTimersByTime(1000);
    expect(first.send).toHaveBeenCalledWith('{"type":"ping"}');
    client.disconnect();
    jest.advanceTimersByTime(5000);
    expect(first.send).toHaveBeenCalledTimes(1);
    expect(FakeSocket.instances).toHaveLength(1);
  });

  test("replacing an open socket disposes its transport, session and heartbeat", async () => {
    await open();
    const old = socket();
    old.receive(JSON.stringify({
      type: "connection", sessionId: "old", payload: { sessionId: "old" },
    }));
    old.close = jest.fn(() => { old.readyState = 2; });
    expect(jest.getTimerCount()).toBe(1);

    const connecting = client.connect();
    // Keep a failed assertion from leaving an unhandled rejection during teardown.
    connecting.catch(() => {});
    const replacement = socket();
    expect(jest.getTimerCount()).toBe(0);
    expect(old.close).toHaveBeenCalledTimes(1);
    expect(client.getSessionId()).toBeNull();
    expect(client.getConnectionInfo()).toBeNull();
    old.onclose({ code: 1000, reason: "replaced" });
    replacement.open();
    await connecting;
    expect(jest.getTimerCount()).toBe(1);
    jest.advanceTimersByTime(1000);
    expect(replacement.send).toHaveBeenCalledTimes(1);
    client.disconnect();
    expect(jest.getTimerCount()).toBe(0);
  });

  test("rejects the pending connect promise when transport closes before opening", async () => {
    client = new WebSocketClient("ws://example.invalid/socket", {
      reconnect: false,
    });
    const connected = client.connect();
    socket().close();
    await expect(connected).rejects.toThrow(
      "WebSocket closed before connection opened"
    );
  });

  test.each([-1, NaN, Infinity, 1.5, Number.MAX_SAFE_INTEGER + 1, "2"])(
    "rejects invalid reconnect attempt limit %s before opening a transport",
    (maxReconnectAttempts) => {
      expect(() => new WebSocketClient("ws://example.invalid/socket", { maxReconnectAttempts }))
        .toThrow(RangeError);
      expect(FakeSocket.instances).toHaveLength(0);
    }
  );

  test("honors zero reconnection attempts", async () => {
    client = new WebSocketClient("ws://example.invalid/socket", {
      maxReconnectAttempts: 0,
    });
    await open();
    socket().close();
    jest.advanceTimersByTime(5000);
    expect(FakeSocket.instances).toHaveLength(1);
  });

  test("uses increasing retry delays and stops after the configured maximum", async () => {
    const error = jest.fn();
    client.onError(error);
    await open();
    socket().close();
    jest.advanceTimersByTime(99);
    expect(FakeSocket.instances).toHaveLength(1);
    jest.advanceTimersByTime(1);
    expect(FakeSocket.instances).toHaveLength(2);
    socket().close();
    jest.advanceTimersByTime(199);
    expect(FakeSocket.instances).toHaveLength(2);
    jest.advanceTimersByTime(1);
    expect(FakeSocket.instances).toHaveLength(3);
    socket().close();
    jest.advanceTimersByTime(5000);
    expect(FakeSocket.instances).toHaveLength(3);
    expect(error).toHaveBeenLastCalledWith(new Error("Failed to reconnect"));
    await Promise.resolve();
  });

  test("manual disconnect clears state immediately and delayed events cannot alter a replacement socket", async () => {
    const events = jest.fn();
    client.onConnection(events);
    await open();
    const old = socket();
    const handshake = (target, id) => target.receive(JSON.stringify({
      type: "connection", sessionId: id, payload: { sessionId: id },
    }));
    handshake(old, "old");
    old.close = jest.fn(() => { old.readyState = 2; });
    client.disconnect();
    expect(client.getSessionId()).toBeNull();
    expect(client.getConnectionInfo()).toBeNull();
    expect(events).toHaveBeenLastCalledWith(false);

    await open();
    const current = socket();
    handshake(current, "current");
    const staleError = jest.fn();
    client.onError(staleError);
    old.receive(JSON.stringify({ type: "connection", sessionId: "stale", payload: {} }));
    old.fail();
    old.onclose({ code: 1000, reason: "delayed close" });
    expect(client.getSessionId()).toBe("current");
    expect(client.getConnectionInfo()).toEqual({ sessionId: "current" });
    expect(events).toHaveBeenLastCalledWith(true);
    expect(staleError).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1000);
    expect(current.send).toHaveBeenCalledWith('{"type":"ping"}');
  });

  test("transport close clears populated session independently of manual disconnect", async () => {
    await open();
    socket().receive(JSON.stringify({
      type: "connection", sessionId: "closed", payload: { sessionId: "closed" },
    }));
    socket().close();
    expect(client.getSessionId()).toBeNull();
    expect(client.getConnectionInfo()).toBeNull();
  });

  test("disabled reconnect emits no reconnect failure even with a zero attempt limit", async () => {
    client = new WebSocketClient("ws://example.invalid/socket", {
      reconnect: false, maxReconnectAttempts: 0,
    });
    const error = jest.fn();
    client.onError(error);
    await open();
    socket().close();
    jest.advanceTimersByTime(5000);
    expect(error).not.toHaveBeenCalled();
    expect(FakeSocket.instances).toHaveLength(1);
  });

  test("cancels a scheduled retry when disconnected", async () => {
    await open();
    socket().close();
    client.disconnect();
    jest.advanceTimersByTime(5000);
    expect(FakeSocket.instances).toHaveLength(1);
  });
});
