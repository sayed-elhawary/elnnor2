module.exports = {
  apps: [
    {
      name: "charity-frontend",
      // بنشغل Vite مباشرة من فولدر node_modules
      script: "node_modules/vite/bin/vite.js",
      // بنمرر البورت والهوست عشان يشتغل على الشبكة
      args: "--host 0.0.0.0 --port 5173",
      cwd: "./",
      interpreter: "C:/Program Files/nodejs/node.exe",
      env: {
        NODE_ENV: "development",
      },
    },
  ],
};