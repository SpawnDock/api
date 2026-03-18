import WebApp from "@twa-dev/sdk";
import { useEffect, useRef, useState } from "react";

const appStyle = {
  background: "{{COLOR_BACKGROUND}}",
  color: "{{COLOR_PRIMARY}}",
};

function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [score, setScore] = useState(0);

  useEffect(() => {
    WebApp.ready();
    WebApp.setHeaderColor("{{THEME_HEADER}}");
    WebApp.MainButton.setText("Play").show();
    WebApp.onEvent("themeChanged", () => {
      WebApp.setHeaderColor("{{THEME_HEADER}}");
    });
    WebApp.MainButton.onClick(() => {
      WebApp.HapticFeedback.impactOccurred("medium");
    });
  }, []);

  return (
    <div style={appStyle}>
      <h1>{{PROJECT_NAME}}</h1>
      <p>Score: {score}</p>
      <canvas
        ref={canvasRef}
        width={320}
        height={480}
        style={{ display: "block", margin: "0 auto", background: "#000" }}
        onClick={() => {
          setScore(s => s + 1);
          WebApp.HapticFeedback.impactOccurred("light");
        }}
      />
    </div>
  );
}

export default App;
