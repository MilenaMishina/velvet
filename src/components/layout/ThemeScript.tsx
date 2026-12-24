export function ThemeScript() {
  const code = `(function(){try{var t=localStorage.getItem('velvet.theme');if(t==='ember'||t==='ink'){document.documentElement.setAttribute('data-theme',t);}}catch(e){}})();`;
  return <script dangerouslySetInnerHTML={{ __html: code }} />;
}
