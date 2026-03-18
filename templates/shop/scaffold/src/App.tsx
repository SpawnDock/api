import WebApp from "@twa-dev/sdk";
import { useEffect, useState } from "react";

const appStyle = {
  background: "{{COLOR_BACKGROUND}}",
  color: "{{COLOR_PRIMARY}}",
};

function App() {
  const [cartCount, setCartCount] = useState(0);

  useEffect(() => {
    WebApp.ready();
    WebApp.setHeaderColor("{{THEME_HEADER}}");
    WebApp.MainButton.setText("Checkout").hide();
    WebApp.onEvent("themeChanged", () => {
      WebApp.setHeaderColor("{{THEME_HEADER}}");
    });
  }, []);

  useEffect(() => {
    if (cartCount > 0) {
      WebApp.MainButton.setText(`Checkout (${cartCount})`).show();
    } else {
      WebApp.MainButton.hide();
    }
  }, [cartCount]);

  return (
    <div style={appStyle}>
      <h1>{{PROJECT_NAME}}</h1>
      <p>Your online shop catalog</p>
      <button onClick={() => {
        setCartCount(c => c + 1);
        WebApp.HapticFeedback.impactOccurred("light");
      }}>
        Add to cart
      </button>
    </div>
  );
}

export default App;
