import { useState } from "react";

function App() {
  const [speed, setSpeed] = useState(2);

  const rotate = async () => {
    await window.unity.setRotateSpeed(speed);
  };

  return (
    <div>
      <h1>Unity Control</h1>

      <input
        type="number"
        value={speed}
        onChange={(e) => setSpeed(Number(e.target.value))}
      />

      <button onClick={rotate}>
        Rotate
      </button>
    </div>
  );
}

export default App;