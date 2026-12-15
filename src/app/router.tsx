import { createBrowserRouter } from "react-router";
import { ChatScreen } from "../features/chat/ChatScreen";
import { HomeScreen } from "../features/chat/HomeScreen";
import { SettingsScreen } from "../features/settings/SettingsScreen";
import { AppShell } from "./AppShell";

export const router = createBrowserRouter([
  {
    path: "/",
    element: <AppShell />,
    children: [
      { index: true, element: <HomeScreen /> },
      { path: "c/:id", element: <ChatScreen /> },
      { path: "settings", element: <SettingsScreen /> },
      { path: "*", element: <HomeScreen /> },
    ],
  },
]);
