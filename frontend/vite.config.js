import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

function createProxyErrorHandler(serviceName, port) {
  return (proxy) => {
    proxy.on('error', (_err, _req, res) => {
      if (res && !res.headersSent && typeof res.writeHead === 'function') {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            error: `${serviceName} is not running on port ${port}. Start it before making API requests.`
          })
        );
      }
    });
  };
}

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5174,
    host: true,
    proxy: {
      '/api/v1': {
        target: 'http://127.0.0.1:5006',
        changeOrigin: true,
        secure: false,
        configure: createProxyErrorHandler('HRMS FastAPI Backend (backend/)', 5006)
      },
      '/api/hrms': {
        target: 'http://127.0.0.1:5006',
        changeOrigin: true,
        secure: false,
        configure: createProxyErrorHandler('HRMS FastAPI Backend (backend/)', 5006)
      },
      '/api/state': {
        target: 'http://127.0.0.1:5006',
        changeOrigin: true,
        secure: false,
        configure: createProxyErrorHandler('HRMS FastAPI Backend (backend/)', 5006)
      },
      '/api/admin': {
        target: 'http://127.0.0.1:5006',
        changeOrigin: true,
        secure: false,
        configure: createProxyErrorHandler('HRMS FastAPI Backend (backend/)', 5006)
      },
      '/api/me': {
        target: 'http://127.0.0.1:5006',
        changeOrigin: true,
        secure: false,
        configure: createProxyErrorHandler('HRMS FastAPI Backend (backend/)', 5006)
      },
      '/api/attendance': {
        target: 'http://127.0.0.1:5006',
        changeOrigin: true,
        secure: false,
        configure: createProxyErrorHandler('HRMS FastAPI Backend (backend/)', 5006)
      },
      '/api': {
        target: 'http://127.0.0.1:5005',
        changeOrigin: true,
        secure: false,
        configure: createProxyErrorHandler('Face Login API (server/)', 5005)
      }
    }
  }
});
