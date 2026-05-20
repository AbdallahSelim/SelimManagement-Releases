import { defineConfig, type Plugin } from 'vite'
import path from 'path'

function sqlProxyPlugin(): Plugin {
  return {
    name: 'sql-proxy',
    configureServer(server) {
      server.middlewares.use('/api/sql', async (req, res, next) => {
        if (req.method !== 'POST') { next(); return }

        let body = '';
        req.on('data', (chunk: Buffer) => body += chunk.toString());
        req.on('end', async () => {
          const target = req.headers['x-supabase-url'] as string | undefined;
          if (!target) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Missing x-supabase-url header' }));
            return;
          }

          try {
            const response = await fetch(target.replace(/\/$/, '') + '/sql', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': req.headers['authorization'] || '',
              },
              body,
            });
            const text = await response.text();
            res.statusCode = response.status;
            res.setHeader('Content-Type', response.headers.get('content-type') || 'application/json');
            res.end(text);
          } catch (e: any) {
            res.statusCode = 502;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: `Proxy error: ${e.message}` }));
          }
        });
      });
    },
  };
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(process.env.npm_package_version || '1.0.0'),
  },
  plugins: [sqlProxyPlugin()],
  base: './',
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    minify: 'terser',
    terserOptions: {
      compress: {
        drop_console: true,
        drop_debugger: true,
      },
    },
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router-dom'],
          supabase: ['@supabase/supabase-js'],
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
})
