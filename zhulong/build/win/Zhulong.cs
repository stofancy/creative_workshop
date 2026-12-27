// 烛龙启动器：自带小服务，用系统里的 Chrome 或 Edge 开一个全屏窗口。关窗即停，不写注册表。
using System; using System.IO; using System.IO.Compression; using System.Net; using System.Net.Sockets; using System.Text; using System.Threading; using System.Diagnostics; using System.Collections.Generic; using System.Reflection; using System.Windows.Forms; using Microsoft.Win32;
[assembly: AssemblyTitle("烛龙")] [assembly: AssemblyProduct("烛龙")] [assembly: AssemblyVersion("1.0.0.0")]
static class Zhulong {
  static readonly Dictionary<string, string> Types = new Dictionary<string, string> { { "html", "text/html; charset=utf-8" }, { "js", "text/javascript; charset=utf-8" }, { "json", "application/json" }, { "png", "image/png" }, { "jpg", "image/jpeg" }, { "webp", "image/webp" }, { "avif", "image/avif" }, { "woff2", "font/woff2" }, { "ogg", "audio/ogg" } };
  static Stream Site() { return Assembly.GetExecutingAssembly().GetManifestResourceStream("site.zip"); }
  static void Serve(TcpClient c) {
    try { using (c) using (var s = c.GetStream()) {
      c.NoDelay = true; s.ReadTimeout = 10000; var b = new byte[16384]; int n = 0; while (n < b.Length) { int k = s.Read(b, n, b.Length - n); if (k <= 0) return; n += k; if (Encoding.ASCII.GetString(b, 0, n).IndexOf("\r\n\r\n") >= 0) break; }
      var q = Encoding.ASCII.GetString(b, 0, n).Split('\r')[0].Split(' '); if (q.Length < 2) return; var p = Uri.UnescapeDataString(q[1].Split('?')[0]).TrimStart('/'); if (p == "") p = "index.html";
      byte[] body = null; using (var z = new ZipArchive(Site(), ZipArchiveMode.Read)) { var e = z.GetEntry(p); if (e != null) { body = new byte[e.Length]; using (var r = e.Open()) { int o = 0, k; while (o < body.Length && (k = r.Read(body, o, body.Length - o)) > 0) o += k; } } }
      string t; if (!Types.TryGetValue(Path.GetExtension(p).TrimStart('.').ToLower(), out t)) t = "application/octet-stream";
      var h = Encoding.ASCII.GetBytes("HTTP/1.1 " + (body == null ? "404 Not Found" : "200 OK") + "\r\nContent-Type: " + t + "\r\nContent-Length: " + (body == null ? 0 : body.Length) + "\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n"); s.Write(h, 0, h.Length); if (body != null && q[0] != "HEAD") s.Write(body, 0, body.Length); s.Flush();
    } } catch (Exception) { }
  }
  static string Find(string exe) {
    foreach (var root in new[] { Registry.CurrentUser, Registry.LocalMachine }) using (var k = root.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\" + exe)) { if (k == null) continue; var v = k.GetValue("") as string; if (v != null && File.Exists(v.Trim('"'))) return v.Trim('"'); } return null;
  }
  // Edge 关窗后还会留一个后台浏览器。只回收本次启动的子进程，不碰用户已开的窗口。
  [System.Runtime.InteropServices.DllImport("kernel32.dll")] static extern IntPtr CreateJobObject(IntPtr attributes, string name);
  [System.Runtime.InteropServices.DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
  [System.Runtime.InteropServices.DllImport("kernel32.dll")] static extern bool TerminateJobObject(IntPtr job, uint code);
  [STAThread] static void Main(string[] args) {
    bool first; var mu = new Mutex(true, "Zhulong.Game", out first); int port = 17931;
    if (first) { TcpListener l; try { l = new TcpListener(IPAddress.Loopback, port); l.Start(256); } catch (SocketException) { l = new TcpListener(IPAddress.Loopback, 0); l.Start(256); } port = ((IPEndPoint)l.LocalEndpoint).Port;
      for (int i = 0; i < 4; i++) { var th = new Thread(() => { while (true) { TcpClient c; try { c = l.AcceptTcpClient(); } catch (Exception) { return; } ThreadPool.QueueUserWorkItem(o => Serve(c)); } }); th.IsBackground = true; th.Start(); } }
    var url = "http://127.0.0.1:" + port + "/?exe"; if (args.Length > 0 && args[0] == "--serve") { Console.WriteLine(url); Thread.Sleep(Timeout.Infinite); }
    var exe = Find("chrome.exe") ?? Find("msedge.exe"); if (exe == null) { Process.Start(url.Replace("?exe", "")); MessageBox.Show("没找到 Chrome 或 Edge，已用默认浏览器打开。\n玩的时候别关这个小窗，关了游戏就停。", "烛龙"); return; }
    var dir = Path.Combine(Environment.GetEnvironmentVariable("LOCALAPPDATA"), "Zhulong"); Directory.CreateDirectory(dir);
    var a = "--app=" + url + " --user-data-dir=\"" + dir + "\" --lang=zh-CN --start-fullscreen --autoplay-policy=no-user-gesture-required --force_high_performance_gpu --ignore-gpu-blocklist --no-first-run --no-default-browser-check --disable-background-mode --disable-extensions --disable-features=Translate,msEdgeSidebarV2,msStartupBoost";
    var job = first && exe.EndsWith("msedge.exe", StringComparison.OrdinalIgnoreCase) ? CreateJobObject(IntPtr.Zero, null) : IntPtr.Zero;
    var pr = Process.Start(new ProcessStartInfo(exe, a) { UseShellExecute = false }); bool owned = job != IntPtr.Zero && AssignProcessToJobObject(job, pr.Handle);
    if (first) pr.WaitForExit(); if (owned) TerminateJobObject(job, 0); GC.KeepAlive(mu);
  }
}
