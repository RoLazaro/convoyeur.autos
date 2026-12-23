module.exports = {
  apps: [
    {
      name: 'convoyeur-draft',
      cwd: '/root/convoyeur-autos/convoyeur.autos',
      script: 'server/server.js',
      env: {
        PORT: 3002,
        DATA_DIR: '/root/convoyeur-autos/data',
        // Brouillon Contabo. En prod OVH : PUBLIC_BASE=https://convoyeur.autos
        PUBLIC_BASE: 'https://13-140-188-156.sslip.io',
        DRIVER_URL_BASE: 'https://13-140-188-156.sslip.io'
      }
    }
  ]
};
