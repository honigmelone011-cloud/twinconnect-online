
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const path = require("path");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    },
    transports: ["websocket", "polling"]
});

app.use(express.static(path.join(__dirname, "public")));

app.get("/health", (req, res) => {
    res.json({
        ok: true,
        service: "TwinConnect",
        rooms: rooms.size
    });
});

const rooms = new Map();

function cleanRoomCode(code) {
    return String(code || "")
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, 6);
}

io.on("connection", socket => {
    console.log("Connected:", socket.id);

    socket.on("create-room", ({ room } = {}) => {
        room = cleanRoomCode(room);

        if (!room) {
            return socket.emit("room-error", "Invalid room code.");
        }

        if (rooms.has(room)) {
            return socket.emit("room-error", "Room already exists.");
        }

        rooms.set(room, {
            host: socket.id,
            guest: null
        });

        socket.join(room);
        socket.data.room = room;
        socket.data.role = "host";

        console.log("Room created:", room);

        socket.emit("room-created", { room });
    });

    socket.on("join-room", ({ room } = {}) => {
        room = cleanRoomCode(room);

        const entry = rooms.get(room);

        if (!entry) {
            return socket.emit("room-error", "Room not found.");
        }

        if (entry.guest) {
            return socket.emit("room-error", "Room is full.");
        }

        entry.guest = socket.id;

        socket.join(room);
        socket.data.room = room;
        socket.data.role = "guest";

        console.log("Guest joined:", room);

        socket.emit("joined", { room });
        io.to(entry.host).emit("peer-joined");
    });

    socket.on("signal", ({ to, data } = {}) => {
        const room = socket.data.room;
        const entry = rooms.get(room);

        if (!entry || !data) return;

        const target = to === "host"
            ? entry.host
            : to === "guest"
                ? entry.guest
                : null;

        if (!target || target === socket.id) return;

        io.to(target).emit("signal", {
            from: socket.data.role,
            data
        });
    });

    socket.on("disconnect", () => {
        const room = socket.data.room;

        if (!room) return;

        const entry = rooms.get(room);

        if (!entry) return;

        console.log("Disconnected:", socket.id);

        if (socket.data.role === "host") {
            if (entry.guest) {
                io.to(entry.guest).emit("peer-left");
            }

            rooms.delete(room);
        } else {
            entry.guest = null;
            io.to(entry.host).emit("peer-left");
        }
    });
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
    console.log(`TwinConnect running on port ${PORT}`);
});
