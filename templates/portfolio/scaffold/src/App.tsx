import WebApp from "@twa-dev/sdk";
import { useEffect } from "react";

const appStyle = {
  background: "{{COLOR_BACKGROUND}}",
  color: "{{COLOR_PRIMARY}}",
};

function App() {
  useEffect(() => {
    WebApp.ready();
    WebApp.setHeaderColor("{{THEME_HEADER}}");
    WebApp.MainButton.setText("Contact Me").show();
    WebApp.onEvent("themeChanged", () => {
      WebApp.setHeaderColor("{{THEME_HEADER}}");
    });
    WebApp.MainButton.onClick(() => {
      WebApp.HapticFeedback.impactOccurred("medium");
      WebApp.openLink("https://t.me/yourusername");
    });
  }, []);

  return (
    <div style={appStyle}>
      <h1>{{PROJECT_NAME}}</h1>
      <p>Projects &amp; Gallery</p>
    </div>
  );
}

export default App;
