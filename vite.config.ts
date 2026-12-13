import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react-swc';
import path from 'path';
import { componentTagger } from 'lovable-tagger';

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  if (mode === 'production' && !process.env.VITE_API_BASE) {
    console.warn(
      '[upasthiti] Warning: VITE_API_BASE is not set for production build. ' +
      'Frontend requests will use relative /api unless VITE_API_BASE is configured.'
    );
  }

  return {
    server: {
      host: '0.0.0.0', // Use IPv4 wildcard for broader compatibility
      port: 8080,
      open: true,
      watch: {
        // Ignore Python virtualenv, backend/DB artifacts, and generated datasets so Vite stays responsive
        ignored: [
          '**/ai-service/**',
          '**/server/**',
          '**/prisma/**',
          '**/dist/**',
          '**/tests/**',
          '**/.git/**',
        ],
      },
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:5000',
          changeOrigin: true,
          secure: false,
        },
      },
    },
    plugins: [
      react(),
      mode === 'development' && process.env.ENABLE_COMPONENT_TAGGER === 'true' && componentTagger(),
    ].filter(Boolean),
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            'react-vendor': ['react', 'react-dom', 'react-router-dom'],
            'ui-vendor': ['lucide-react', 'framer-motion'],
            'query-vendor': ['@tanstack/react-query'],
          },
        },
      },
    },
    optimizeDeps: {
      entries: ['index.html', 'src/main.tsx'],
      include: [
        'react',
        'react-dom',
        'react-router-dom',
        '@tanstack/react-query',
        'lucide-react',
      ],
      esbuildOptions: {
        tsconfigRaw: {
          compilerOptions: {
            paths: {
              '@/*': ['src/*'],
            },
          },
        },
      },
    },
  };
});