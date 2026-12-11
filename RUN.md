# Run

Needs Node.js, .NET 10, and Docker Desktop (or a local PostgreSQL).

## Start

```bash
npm install
npm run demo
```

Open the URL that Vite prints.

## Stop

Press `Ctrl+C`.

## Start and stop the backend only

```bash
npm run backend:start
npm run backend:status
npm run backend:stop
```

## Run the frontend separately

```bash
npm run backend:start
npm run dev
```

## Keep the database

```bash
npm run backend:stop -- --keep-db
```
