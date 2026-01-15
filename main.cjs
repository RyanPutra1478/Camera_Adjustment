const { app, BrowserWindow } = require('electron');
const path = require('path');
const { WebSocketServer } = require('ws');
const { networkInterfaces } = require('os');

// --- WebSocket Server Logic ---
function getWifiIpAddress() {
  const nets = networkInterfaces();
  let wifiIp = null;
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        const lowerName = name.toLowerCase();
        if (lowerName.includes('wi-fi') || lowerName.includes('wlan')) {
          wifiIp = net.address;
          break;
        }
      }
    }
    if (wifiIp) break;
  }
  return wifiIp || '127.0.0.1';
}

const myIpAddress = getWifiIpAddress();
const wss = new WebSocketServer({ port: 8080 });

wss.on('connection', (ws, req) => {
  const ip = req.socket.remoteAddress;
  console.log(`[Server] Client connected: ${ip}`);

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message.toString());
      
      if (data.source === 'web' && data.type === 'REQUEST_IP') {
        const currentIp = getWifiIpAddress();
        console.log(`[Server] Web requested IP. Sending: ${currentIp}`);
        ws.send(JSON.stringify({
          source: 'server',
          type: 'SERVER_IP',
          payload: currentIp
        }));
      } 
      else if (data.source === 'web' && data.payload) {
        // Broadcast filter updates from Web to HP
        wss.clients.forEach(client => {
          if (client !== ws && client.readyState === 1) {
            client.send(JSON.stringify(data.payload));
          }
        });
      }
      else if (data.source === 'hp' && (data.type === 'raw_snapshot' || data.type === 'snapshot')) {
        console.log(`[Server] Forwarding snapshot (${data.payload.length} bytes)`);
        wss.clients.forEach(client => {
          if (client !== ws && client.readyState === 1) {
            client.send(JSON.stringify(data));
          }
        });
      }
    } catch (e) {
      console.error('[Server] Message error:', e);
    }
  });
});

console.log(`[Server] Integrated WS Server running on port 8080`);
// -----------------------------

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    titleBarStyle: 'hiddenInset',
    backgroundColor: '#050505',
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
  });

  if (process.env.ELECTRON_START_URL) {
    win.loadURL(process.env.ELECTRON_START_URL);
  } else {
    const indexPath = path.join(__dirname, 'dist', 'index.html');
    win.loadFile(indexPath);
  }
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
