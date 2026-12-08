/**
 * PM2 process definition for the SBMS API.
 *
 * Secrets (DB_*, JWT_SECRET, MFA_ENCRYPTION_KEY, CLOUDINARY_*, MAPTILER_*,
 * SMS provider credentials) come from the environment or a secret manager.
 * Nothing sensitive belongs in this file.
 */
const baseEnv = {
  NODE_ENV: 'development',
  HOST: '0.0.0.0',
  PORT: '4242',
  API_BASE: '/api/v1',
  DEFAULT_TIMEZONE: 'Africa/Addis_Ababa',
};

module.exports = {
  apps: [{
    name: 'sbms-api',
    script: './dist/index.js',
    instances: 1,
    autorestart: true,
    watch: false,
    max_memory_restart: '1G',
    env: { ...baseEnv },
    env_production: { ...baseEnv, NODE_ENV: 'production' },
    error_file: './logs/pm2-error.log',
    out_file: './logs/pm2-out.log',
    log_date_format: 'YYYY-MM-DD HH:mm:ss',
  }],
};
