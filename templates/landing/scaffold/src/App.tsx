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
  }, []);

  return (
    <div style={appStyle}>
      <h1>{{PROJECT_NAME}}</h1>
    </div>
  );
}

export default App;
