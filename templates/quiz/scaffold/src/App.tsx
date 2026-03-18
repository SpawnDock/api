import WebApp from "@twa-dev/sdk";
import { useEffect, useState } from "react";

const appStyle = {
  background: "{{COLOR_BACKGROUND}}",
  color: "{{COLOR_PRIMARY}}",
};

function App() {
  const [current, setCurrent] = useState(0);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    WebApp.ready();
    WebApp.setHeaderColor("{{THEME_HEADER}}");
    WebApp.onEvent("themeChanged", () => {
      WebApp.setHeaderColor("{{THEME_HEADER}}");
    });
  }, []);

  useEffect(() => {
    if (finished) {
      WebApp.MainButton.setText("Share Result").show();
      WebApp.MainButton.onClick(() => {
        WebApp.HapticFeedback.notificationOccurred("success");
      });
    } else {
      WebApp.MainButton.hide();
    }
  }, [finished]);

  return (
    <div style={appStyle}>
      <h1>{{PROJECT_NAME}}</h1>
      {finished ? (
        <p>Your score: {score}</p>
      ) : (
        <p>Question {current + 1}</p>
      )}
    </div>
  );
}

export default App;
