const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

app.use(express.static(path.join(__dirname, "public")));
app.get("/health", (_req, res) => res.json({ ok: true }));

const rooms = new Map();

io.on("connection", socket => {
  socket.on("create-room", ({ room }) => {
    room = String(room || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
    if (!room) return socket.emit("room-error", "Invalid room code.");
    if (rooms.has(room)) return socket.emit("room-error", "That room already exists. Create another.");
    rooms.set(room, { host: socket.id, guest: null });
    socket.join(room);
    socket.data.room = room;
    socket.data.role = "host";
    socket.emit("room-created");
  });

  socket.on("join-room", ({ room }) => {
    room = String(room || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
    const entry = rooms.get(room);
    if (!entry) return socket.emit("room-error", "Room not found. Check the code.");
    if (entry.guest) return socket.emit("room-error", "This room already has two devices.");
    entry.guest = socket.id;
    socket.join(room);
    socket.data.room = room;
    socket.data.role = "guest";
    socket.emit("joined");
    io.to(entry.host).emit("peer-joined");
  });

  socket.on("signal", ({ room, to, data }) => {
    const entry = rooms.get(room);
    if (!entry) return;
    const target = to === "host" ? entry.host : entry.guest;
    if (target) io.to(target).emit("signal", { from: socket.data.role, data });
  });

  socket.on("disconnect", () => {
    const room = socket.data.room;
    if (!room) return;
    const entry = rooms.get(room);
    if (!entry) return;
    const other = socket.data.role === "host" ? entry.guest : entry.host;
    if (other) io.to(other).emit("peer-left");
    if (socket.data.role === "host" || !entry.host) rooms.delete(room);
    else entry.guest = null;
  });
});

const port = process.env.PORT || 3000;
server.listen(port, () => console.log(`TwinConnect Online listening on http://localhost:${port}`));
