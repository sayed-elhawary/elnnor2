module.exports = {
  apps: [
    {
      name: "charity-server",
      cwd: "./server",
      script: "server.js",
      interpreter: "node",
      env: {
        TZ: "Africa/Cairo"
      },
      autorestart: true,
      restart_delay: 3000,
      time: true
    },
    {
      name: "charity-client",
      cwd: "./client",
      script: "./node_modules/vite/bin/vite.js",
      interpreter: "node",
      args: "--host 0.0.0.0",
      autorestart: true,
      restart_delay: 3000,
      time: true
    }
  ]
};

