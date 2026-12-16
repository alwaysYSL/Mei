import { createBrowserRouter } from "react-router";
import { ChatRoute } from "../features/chat/ChatScreen";
import { HomeScreen } from "../features/chat/HomeScreen";
import { ModelsScreen } from "../features/models/ModelsScreen";
import { ProviderScreen } from "../features/providers/ProviderScreen";
import { ProvidersScreen } from "../features/providers/ProvidersScreen";
import { MarkPreviewScreen } from "../features/settings/MarkPreviewScreen";
import { DataScreen } from "../features/settings/DataScreen";
import { SettingsScreen } from "../features/settings/SettingsScreen";
import { AppShell } from "./AppShell";

export const router = createBrowserRouter([
  {
    path: "/",
    element: <AppShell />,
    children: [
      { index: true, element: <HomeScreen /> },
      { path: "c/:id", element: <ChatRoute /> },
      { path: "settings", element: <SettingsScreen /> },
      { path: "settings/providers", element: <ProvidersScreen /> },
      { path: "settings/providers/:id", element: <ProviderScreen /> },
      { path: "settings/models", element: <ModelsScreen /> },
      { path: "settings/data", element: <DataScreen /> },
      ...(__CHANNEL__ === "dev" ? [{ path: "settings/mei-mark", element: <MarkPreviewScreen /> }] : []),
      { path: "*", element: <HomeScreen /> },
    ],
  },
]);
