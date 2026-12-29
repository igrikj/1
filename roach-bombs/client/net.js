export function connectWs(onMsg, onClose) {
  return new Promise((ok, no) => {
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    let open = false;
    ws.onopen = () => { open = true; ok({ send: (m) => ws.readyState === 1 && ws.send(JSON.stringify(m)) }); };
    ws.onmessage = (e) => onMsg(JSON.parse(e.data));
    ws.onclose = () => (open ? onClose() : no(new Error('The server is not responding.')));
  });
}
