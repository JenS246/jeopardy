module.exports = {
  apps: [
    {
      name: "jeopardy-local",
      cwd: "/config/projects/jeopardy",
      script: ".venv/bin/gunicorn",
      interpreter: "none",
      args: "--chdir django_backend --bind 0.0.0.0:8787 --workers 2 --threads 4 --timeout 30 config.wsgi:application",
      autorestart: true,
      max_memory_restart: "300M",
    },
  ],
};
