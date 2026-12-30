import { createBrowserRouter } from "react-router";
import { HomeScreen } from "../features/chat/HomeScreen";
import { AppShell } from "./AppShell";
import { loadChat } from "./preload";

// Hanya layar sambutan yang ada di bundle awal. Layar lain dimuat saat dibuka (`lazy`); layar chat
// juga dimuat di latar belakang setelah intro (preload.ts). Router menunggu modulnya siap sebelum
// berpindah, jadi tidak ada layar kosong di tengah transisi.

export const router = createBrowserRouter([
  {
    path: "/",
    element: <AppShell />,
    children: [
      { index: true, element: <HomeScreen /> },
      { path: "c/:id", lazy: () => loadChat().then((m) => ({ Component: m.ChatRoute })) },
      { path: "imagine", lazy: () => import("../features/imagine/ImagineScreen").then((m) => ({ Component: m.ImagineScreen })) },
      { path: "imagine/:id", lazy: () => import("../features/imagine/ImagineDetailScreen").then((m) => ({ Component: m.ImagineDetailScreen })) },
      { path: "settings", lazy: () => import("../features/settings/SettingsScreen").then((m) => ({ Component: m.SettingsScreen })) },
      { path: "settings/appearance", lazy: () => import("../features/settings/PreferenceScreens").then((m) => ({ Component: m.AppearanceScreen })) },
      { path: "settings/appearance/accent", lazy: () => import("../features/settings/AccentScreens").then((m) => ({ Component: m.AccentPartsScreen })) },
      { path: "settings/chat", lazy: () => import("../features/settings/PreferenceScreens").then((m) => ({ Component: m.ChatPrefsScreen })) },
      { path: "settings/personal", lazy: () => import("../features/settings/PreferenceScreens").then((m) => ({ Component: m.PersonalScreen })) },
      { path: "settings/about", lazy: () => import("../features/settings/PreferenceScreens").then((m) => ({ Component: m.AboutScreen })) },
      { path: "settings/providers", lazy: () => import("../features/providers/ProvidersScreen").then((m) => ({ Component: m.ProvidersScreen })) },
      { path: "settings/providers/:id", lazy: () => import("../features/providers/ProviderScreen").then((m) => ({ Component: m.ProviderScreen })) },
      { path: "settings/models", lazy: () => import("../features/models/ModelsScreen").then((m) => ({ Component: m.ModelsScreen })) },
      { path: "settings/tools", lazy: () => import("../features/settings/ToolsScreen").then((m) => ({ Component: m.ToolsScreen })) },
      { path: "settings/memory", lazy: () => import("../features/settings/MemoryScreen").then((m) => ({ Component: m.MemoryScreen })) },
      { path: "settings/reminders", lazy: () => import("../features/settings/RemindersScreen").then((m) => ({ Component: m.RemindersScreen })) },
      { path: "settings/tools/github", lazy: () => import("../features/github/GitHubScreen").then((m) => ({ Component: m.GitHubScreen })) },
      { path: "settings/tools/imagine", lazy: () => import("../features/imagine/ImagineSettingsScreen").then((m) => ({ Component: m.ImagineSettingsScreen })) },
      { path: "settings/tools/web", lazy: () => import("../features/settings/WebSearchScreen").then((m) => ({ Component: m.WebSearchScreen })) },
      { path: "settings/tools/excluded", lazy: () => import("../features/settings/PhoneManageScreens").then((m) => ({ Component: m.ExcludedFoldersScreen })) },
      { path: "settings/tools/photos", lazy: () => import("../features/settings/PhotoIndexScreen").then((m) => ({ Component: m.PhotoIndexScreen })) },
      { path: "settings/tools/index", lazy: () => import("../features/settings/IndexScreen").then((m) => ({ Component: m.IndexScreen })) },
      { path: "settings/tools/log", lazy: () => import("../features/settings/PhoneManageScreens").then((m) => ({ Component: m.ActionLogScreen })) },
      { path: "settings/tools/trash", lazy: () => import("../features/settings/PhoneManageScreens").then((m) => ({ Component: m.TrashScreen })) },
      { path: "settings/data", lazy: () => import("../features/settings/DataScreen").then((m) => ({ Component: m.DataScreen })) },
      ...(__CHANNEL__ === "dev"
        ? [{ path: "settings/mei-mark", lazy: () => import("../features/settings/MarkPreviewScreen").then((m) => ({ Component: m.MarkPreviewScreen })) }]
        : []),
      { path: "*", element: <HomeScreen /> },
    ],
  },
]);
