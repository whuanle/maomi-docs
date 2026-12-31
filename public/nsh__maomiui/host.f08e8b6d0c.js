function createThemeHost(player) {
  // Standalone and cross-origin previews follow the browser's theme.
  const container = window.frameElement;
  if (container) {
    const sync = () => {
      const scheme = getComputedStyle(container).colorScheme;
      if (scheme === "dark" || scheme === "light") player.setDark(scheme === "dark");
    };
    const observer = new MutationObserver(sync);
    observer.observe(container.ownerDocument.documentElement, { attributes: true, attributeFilter: ["style"] });
    sync();
    window.addEventListener("pagehide", () => observer.disconnect(), { once: true });
  }
  let counter;
  return {
    async call(name, value) {
      if (name !== "increment") throw new Error("Unknown host function: " + name);
      if (!counter) {
        const { instance } = await WebAssembly.instantiateStreaming(fetch("./RustCounter.wasm"));
        counter = instance.exports;
      }
      return counter.increment(value);
    },
  };
}

// Included only by the docs build. NSH awaits createHost before reading #nsh-params.
export async function createHost(player) {
  const data = document.getElementById("nsh-params");
  const params = JSON.parse(data.textContent);
  const requested = new URLSearchParams(location.search).get("lang") === "en" ? "en" : "zh";
  async function load(language) {
    const read = async name => {
      const response = await fetch("./locales/" + language + "/" + name + ".json");
      if (!response.ok) throw new Error("Missing preview messages: " + name);
      return response.json();
    };
    const [common, page] = await Promise.all([read("common"), read(params.scope)]);
    return { ...common, ...page };
  }
  let language = requested;
  let messages;
  try {
    messages = await load(language);
  } catch (error) {
    if (language === "zh") throw error;
    console.warn(error);
    language = "zh";
    messages = await load(language);
  }
  const locale = language === "en" ? "en-US" : "zh-CN";
  document.documentElement.lang = locale;
  data.textContent = JSON.stringify({ ...params, locale, messages });
  return createThemeHost(player);
}
