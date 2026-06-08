import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { App } from "./App.jsx";
import { CaptionEditorPage } from "./pages/CaptionEditorPage.jsx";
import { CombineEditorPage } from "./pages/CombineEditorPage.jsx";
import { SplitEditorPage } from "./pages/SplitEditorPage.jsx";
import "./styles.css";

createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <Routes>
      <Route path="/" element={<App />} />
      <Route path="/caption-editor" element={<CaptionEditorPage />} />
      <Route path="/combine-editor" element={<CombineEditorPage />} />
      <Route path="/split-editor" element={<SplitEditorPage />} />
    </Routes>
  </BrowserRouter>
);
