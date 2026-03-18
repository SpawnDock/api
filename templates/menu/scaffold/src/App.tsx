import WebApp from "@twa-dev/sdk";
import { useEffect, useState } from "react";

const appStyle = {
  background: "{{COLOR_BACKGROUND}}",
  color: "{{COLOR_PRIMARY}}",
};

function App() {
  const [cartTotal, setCartTotal] = useState(0);

  useEffect(() => {
    WebApp.ready();
    WebApp.setHeaderColor("{{THEME_HEADER}}");
    WebApp.MainButton.setText("Order").hide();
    WebApp.onEvent("themeChanged", () => {
      WebApp.setHeaderColor("{{THEME_HEADER}}");
    });
  }, []);

  useEffect(() => {
    if (cartTotal > 0) {
      WebApp.MainButton.setText(`Order — $${cartTotal.toFixed(2)}`).show();
    } else {
      WebApp.MainButton.hide();
    }
  }, [cartTotal]);

  return (
    <div style={appStyle}>
      <h1>{{PROJECT_NAME}}</h1>
      <p>Browse our menu</p>
      <button onClick={() => {
        setCartTotal(t => t + 9.99);
        WebApp.HapticFeedback.impactOccurred("light");
      }}>
        Add item
      </button>
    </div>
  );
}

export default App;
