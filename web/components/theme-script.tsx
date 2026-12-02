/** Sets `data-theme` on `<html>` before hydration to prevent theme flash. */
export function ThemeScript() {
  const code = `(function(){try{var t=localStorage.getItem("conceito-theme");if(t!=="light"&&t!=="dark"){t=window.matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";}document.documentElement.dataset.theme=t;}catch(e){}})();`;
  return <script dangerouslySetInnerHTML={{ __html: code }} />;
}
