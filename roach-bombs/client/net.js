export function connectWs(onMsg, onClose, url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`) {
  return new Promise((ok, no) => {
    const ws = new WebSocket(url);
    let open = false;
    ws.onopen = () => { open = true; ok({ send: (m) => ws.readyState === 1 && ws.send(JSON.stringify(m)), close: () => { ws.onclose = null; ws.close(); } }); };
    ws.onmessage = (e) => onMsg(JSON.parse(e.data));
    ws.onclose = () => (open ? onClose() : no(new Error('The server is not responding. Try again in a minute.')));
  });
}
