// Compiled with the Windows .NET Framework compiler. No shell, network access,
// elevation, user profile writes or arbitrary arguments to either app.
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

internal static class PortableUpdate
{
    static readonly string Stage = AppDomain.CurrentDomain.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar);
    static readonly string Pending = Path.Combine(Stage, "pending.exe");
    static readonly string Previous = Path.Combine(Stage, "previous.exe");
    static string target, id, original, expected, version, data, library, origin;

    [DllImport("kernel32.dll", CharSet=CharSet.Unicode)]
    static extern IntPtr CreateJobObject(IntPtr security, string name);
    [DllImport("kernel32.dll")]
    static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll")]
    static extern bool TerminateJobObject(IntPtr job, uint code);
    [DllImport("kernel32.dll")]
    static extern bool CloseHandle(IntPtr handle);

    static void Require(bool condition) {
        if (!condition) throw new InvalidOperationException();
    }

    static void Regular(string file) {
        Require((File.GetAttributes(file) & FileAttributes.ReparsePoint) == 0);
    }

    static string Hash(string file) {
        Regular(file);
        using (var stream = File.Open(file, FileMode.Open, FileAccess.Read, FileShare.Read))
        using (var hash = SHA256.Create())
            return BitConverter.ToString(hash.ComputeHash(stream)).Replace("-", "").ToLowerInvariant();
    }

    static void Signal(string name) {
        var file = Path.Combine(Stage, name);
        using (var stream = new FileStream(file, FileMode.CreateNew, FileAccess.Write, FileShare.None)) {
            var bytes = Encoding.ASCII.GetBytes(id);
            stream.Write(bytes, 0, bytes.Length);
            stream.Flush(true);
        }
    }

    static bool Received(string name) {
        string file = Path.Combine(Stage, name);
        try {
            if (!File.Exists(file)) return false;
            Regular(file);
            return new FileInfo(file).Length == id.Length && File.ReadAllText(file) == id;
        } catch (IOException) { return false; }
    }

    static void Prepare(string[] a) {
        Require(a.Length == 10);
        id = a[1]; original = a[4]; expected = a[5]; version = a[6]; data = a[7]; library = a[8]; origin = a[9];
        Require(Regex.IsMatch(id, @"\A[a-f0-9]{32}\z") && Path.GetFileName(Stage) == ".optodeck-update-" + id);
        Require(Regex.IsMatch(a[0], @"\AOptoDeck(?:-Portable)?(?:-\d+\.\d+\.\d+)?(?: \(\d+\))?\.exe\z", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant));
        Require(Regex.IsMatch(version, @"\A\d{1,6}\.\d{1,6}\.\d{1,6}\z"));
        foreach (var value in new[] { original, expected, data }) Require(Regex.IsMatch(value, @"\A[a-f0-9]{64}\z"));
        Require(original != expected && (library == "OptoDeck" || library == "pvsk-lab-workbench" || library == "钙钛矿研究工作台"));
        Require(origin == "optodeck" || origin == "pvsk-lab");
        Regular(Stage);
        target = Path.Combine(Directory.GetParent(Stage).FullName, a[0]);
        using (var launcher = Process.GetProcessById(int.Parse(a[2])))
        using (var editor = Process.GetProcessById(int.Parse(a[3]))) {
            Require(string.Equals(launcher.MainModule.FileName, target, StringComparison.OrdinalIgnoreCase));
            Require(Hash(target) == original && Hash(Pending) == expected && !File.Exists(Previous));
            Signal("waiting");
            var timer = Stopwatch.StartNew();
            while (!Received("install")) {
                Require(timer.ElapsedMilliseconds < 45000);
                Thread.Sleep(100);
            }
            Require(editor.WaitForExit(90000) && launcher.WaitForExit(90000));
        }
    }

    static Process Launch(bool trial) {
        var info = new ProcessStartInfo(target) { UseShellExecute = false, WorkingDirectory = Path.GetDirectoryName(target) };
        foreach (string key in new[] { "PORTABLE_EXECUTABLE_FILE", "PORTABLE_EXECUTABLE_DIR", "PORTABLE_EXECUTABLE_APP_FILENAME",
            "OPTODECK_TRIAL", "OPTODECK_EXPECTED", "OPTODECK_LIBRARY", "OPTODECK_ORIGIN", "OPTODECK_DATA", "OPTODECK_ROLLBACK" })
            info.EnvironmentVariables.Remove(key);
        if (trial) {
            info.EnvironmentVariables["OPTODECK_TRIAL"] = id;
            info.EnvironmentVariables["OPTODECK_EXPECTED"] = version;
            info.EnvironmentVariables["OPTODECK_DATA"] = data;
            info.EnvironmentVariables["OPTODECK_LIBRARY"] = library;
            info.EnvironmentVariables["OPTODECK_ORIGIN"] = origin;
        } else info.EnvironmentVariables["OPTODECK_ROLLBACK"] = "1";
        return Process.Start(info);
    }

    // Only the still-hidden trial and its children belong to this job. The
    // previous user session has exited normally before this function runs.
    static bool TryStart() {
        IntPtr job = CreateJobObject(IntPtr.Zero, null);
        Require(job != IntPtr.Zero);
        bool accepted = false, assigned = false;
        Process candidate = null;
        try {
            candidate = Launch(true);
            assigned = AssignProcessToJobObject(job, candidate.Handle);
            Require(assigned);
            var timer = Stopwatch.StartNew();
            while (timer.ElapsedMilliseconds < 300000) {
                if (candidate.WaitForExit(150)) return false;
                if (!Received("healthy")) continue;
                if (candidate.WaitForExit(1800)) return false;
                Require(Hash(target) == expected);
                Signal("accepted");
                accepted = true;
                return true;
            }
            return false;
        } finally {
            if (!accepted && candidate != null) {
                if (assigned) TerminateJobObject(job, 1);
                else if (!candidate.HasExited) candidate.Kill();
                candidate.WaitForExit(15000);
            }
            if (candidate != null) candidate.Dispose();
            CloseHandle(job);
        }
    }

    static void Replace(string source, string keep) {
        for (int i=0; ; i++) {
            try {
                File.Replace(source, target, keep);
                return;
            } catch (IOException) { if (i >= 59) throw; }
              catch (UnauthorizedAccessException) { if (i >= 59) throw; }
            Thread.Sleep(250);
        }
    }

    static void Recover() {
        if (File.Exists(Previous)) {
            Require(Hash(Previous) == original);
            if (!File.Exists(target)) File.Move(Previous, target);
            else Replace(Previous, Path.Combine(Stage, "failed.exe"));
        }
        Require(Hash(target) == original);
        using (var restored = Launch(false)) { }
        Signal("rolled-back");
    }

    static int Main(string[] args) {
        try { Prepare(args); } catch { return 2; }
        try {
            Require(Hash(target) == original && Hash(Pending) == expected);
            Replace(Pending, Previous);
            Require(Hash(target) == expected && Hash(Previous) == original);
            if (TryStart()) return 0;
        } catch { /* Handle any incomplete swap or unsuccessful startup below. */ }
        try { Recover(); return 3; }
        catch {
            try { Signal("recovery-needed"); } catch { }
            return 4;
        }
    }
}
