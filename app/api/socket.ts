import {io} from "socket.io-client";

// Produccion por defecto; en local NEXT_PUBLIC_SOCKET_URL en .env.local (ej. http://localhost:3002).
const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL || "https://backend-difar.backend-l23.click";

const socket = io(SOCKET_URL);

export default socket;