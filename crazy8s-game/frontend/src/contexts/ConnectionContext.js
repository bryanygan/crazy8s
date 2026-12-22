import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { io } from 'socket.io-client';
import { SERVER_URL } from '../config';

const ConnectionContext = createContext(null);

export const ConnectionProvider = ({ children }) => {
  const [socket, setSocket] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const socketRef = useRef(null);

  const disconnect = useCallback(() => {
    socketRef.current?.removeAllListeners();
    socketRef.current?.disconnect();
    socketRef.current = null;
    setSocket(null);
    setIsConnected(false);
  }, []);

  // Opens a connection, replacing any existing one. Socket.IO keeps retrying
  // by itself, waiting longer each time.
  const connect = useCallback((token = null) => {
    disconnect();
    const newSocket = io(SERVER_URL, {
      auth: token ? { token } : {},
      transports: ['websocket', 'polling'],
      reconnectionDelay: 500,
      reconnectionDelayMax: 5000
    });
    newSocket.on('connect', () => setIsConnected(true));
    newSocket.on('disconnect', (reason) => {
      setIsConnected(false);
      // Socket.IO does not retry when the server closed the connection itself
      if (reason === 'io server disconnect') setTimeout(() => socketRef.current === newSocket && newSocket.connect(), 2000);
    });
    socketRef.current = newSocket;
    setSocket(newSocket);
  }, [disconnect]);

  useEffect(() => disconnect, [disconnect]);

  return (
    <ConnectionContext.Provider value={{ socket, isConnected, connect, disconnect }}>
      {children}
    </ConnectionContext.Provider>
  );
};

export const useConnection = () => {
  const context = useContext(ConnectionContext);
  if (!context) {
    throw new Error('useConnection must be used within a ConnectionProvider');
  }
  return context;
};

export default ConnectionContext;
