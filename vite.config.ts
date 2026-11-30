import fs from 'node:fs';
import path from 'node:path';
import basicSsl from '@vitejs/plugin-basic-ssl';
import react from '@vitejs/plugin-react';
import { Plugin, defineConfig } from 'vite';
import { scanmoApiPlugin } from './server/scanmoApiPlugin';

const certFile = path.resolve(__dirname, '.certs/localhost.pem');
const keyFile = path.resolve(__dirname, '.certs/localhost-key.pem');
const hasMkcert = fs.existsSync(certFile) && fs.existsSync(keyFile);

function caDownloadPlugin(): Plugin {
  return {
    name: 'scanmo-ca-download',
    configureServer(server) {
      server.middlewares.use('/scanmo-ca.crt', (_req, res, next) => {
        const caFile = path.resolve(__dirname, 'public/scanmo-ca.crt');
        if (!fs.existsSync(caFile)) return next();
        res.setHeader('Content-Type', 'application/x-x509-ca-cert');
        res.setHeader('Content-Disposition', 'attachment; filename="scanmo-ca.crt"');
        res.end(fs.readFileSync(caFile));
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), ...(hasMkcert ? [] : [basicSsl()]), scanmoApiPlugin(), caDownloadPlugin()],
  server: {
    host: true,
    allowedHosts: true,
    https: hasMkcert
      ? {
          cert: fs.readFileSync(certFile),
          key: fs.readFileSync(keyFile),
        }
      : true,
  },
  preview: {
    host: true,
    port: 5173,
    allowedHosts: true,
    https: hasMkcert
      ? {
          cert: fs.readFileSync(certFile),
          key: fs.readFileSync(keyFile),
        }
      : true,
  },
});
