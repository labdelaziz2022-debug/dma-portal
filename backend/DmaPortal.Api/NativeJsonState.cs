using System.Collections.Concurrent;
using System.Text.Json;
using System.Text;
using System.Security.Cryptography;
namespace DmaPortal.Api;

/// <summary>Private single-owner JSON configuration with cross-instance locking and atomic commits.</summary>
public sealed class NativeJsonState<T> where T:class {
    private static readonly ConcurrentDictionary<string,SemaphoreSlim> Gates=new();
    private readonly string file;
    private readonly Func<T> defaults;
    public NativeJsonState(IConfiguration config,string name,Func<T> defaults){
        var directory=config["Portal:StateDirectory"];
        if(string.IsNullOrWhiteSpace(directory)||!Path.IsPathFullyQualified(directory))throw new InvalidOperationException("Portal:StateDirectory must be an absolute private directory.");
        var full=Path.GetFullPath(directory);
        if(full.Split(new[]{Path.DirectorySeparatorChar,Path.AltDirectorySeparatorChar}).Any(part=>part.Equals("wwwroot",StringComparison.OrdinalIgnoreCase)||part.Equals("public",StringComparison.OrdinalIgnoreCase)||part.Equals("dist",StringComparison.OrdinalIgnoreCase)))throw new InvalidOperationException("JSON state must be outside public/static folders.");
        for(var current=new DirectoryInfo(full);current is not null;current=current.Parent)if(current.Exists&&(current.Attributes&FileAttributes.ReparsePoint)!=0)throw new InvalidOperationException("JSON state cannot use symlink directories.");
        Directory.CreateDirectory(full);if(!OperatingSystem.IsWindows())File.SetUnixFileMode(full,UnixFileMode.UserRead|UnixFileMode.UserWrite|UnixFileMode.UserExecute);
        file=Path.Combine(full,name+".json");this.defaults=defaults;
    }
    public static bool Configured(IConfiguration config)=>!string.IsNullOrWhiteSpace(config["Portal:StateDirectory"]);
    public static void CheckWritable(IConfiguration config){
        var path=Path.Combine(config["Portal:StateDirectory"]!,".probe-"+Guid.NewGuid()+".tmp");
        try{using var stream=OpenPrivate(path,FileMode.CreateNew,FileAccess.Write,FileShare.None);stream.WriteByte(0);stream.Flush(true);}finally{if(File.Exists(path))File.Delete(path);}
    }
    public async Task ImportIfMissing(Func<Task<T>> importer,CancellationToken ct){
        if(File.Exists(file))return;
        var imported=await importer();await Access(true,_=>true,ct,"migration","sql-to-json",imported,true);
    }
    public async Task<R> Access<R>(bool write,Func<T,R> action,CancellationToken ct,string actor="",string operation="",T? seed=null,bool onlyIfMissing=false){
        var gate=Gates.GetOrAdd(file,_=>new SemaphoreSlim(1,1));await gate.WaitAsync(ct);
        try{
            FileStream? lease=null;
            for(var attempt=0;lease is null;attempt++){
                ct.ThrowIfCancellationRequested();
                try{lease=OpenPrivate(file+".lock",FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None);}
                catch(IOException) when(attempt<100){await Task.Delay(20,ct);}
            }
            await using var ownedLease=lease;
            T state;
            if(File.Exists(file)){
                if(onlyIfMissing)return default!;
                if((File.GetAttributes(file)&FileAttributes.ReparsePoint)!=0||new FileInfo(file).Length>16*1024*1024)throw new InvalidOperationException("Invalid private JSON state file.");
                using var document=JsonDocument.Parse(await File.ReadAllTextAsync(file,ct));
                var root=document.RootElement;if(root.GetProperty("version").GetInt32()!=1)throw new InvalidOperationException("Unsupported JSON state version.");
                var data=root.GetProperty("data");var checksum=root.GetProperty("checksum").GetString()??"";
                if(!CryptographicOperations.FixedTimeEquals(Convert.FromHexString(checksum),SHA256.HashData(Encoding.UTF8.GetBytes(data.GetRawText()))))throw new InvalidOperationException("JSON state checksum mismatch. Restore a valid backup.");
                state=data.Deserialize<T>()??throw new InvalidOperationException("JSON state is null.");
            }else{
                if(File.Exists(file+".backup.json"))throw new InvalidOperationException("JSON state is missing while a backup exists. Restore before starting.");
                state=seed??defaults();
            }
            var result=action(state);
            if(write){
                var payload=JsonSerializer.Serialize(state);var checksum=Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(payload)));var bytes=Encoding.UTF8.GetBytes("{\"version\":1,\"checksum\":\""+checksum+"\",\"data\":"+payload+"}");if(bytes.Length>16*1024*1024)throw new InvalidOperationException("JSON state exceeds 16 MB.");
                var temporary=file+"."+Guid.NewGuid()+".tmp";
                try{
                    await using(var stream=OpenPrivate(temporary,FileMode.CreateNew,FileAccess.Write,FileShare.None)){await stream.WriteAsync(bytes,ct);stream.Flush(true);}
                    if(File.Exists(file)){if(File.Exists(file+".backup.json")&&(File.GetAttributes(file+".backup.json")&FileAttributes.ReparsePoint)!=0)throw new InvalidOperationException("State backup cannot be a link.");File.Copy(file,file+".backup.json",true);if(!OperatingSystem.IsWindows())File.SetUnixFileMode(file+".backup.json",UnixFileMode.UserRead|UnixFileMode.UserWrite);}
                    File.Move(temporary,file,true);
                    Console.WriteLine(JsonSerializer.Serialize(new{eventName="portal_json_commit",actor,operation,file=Path.GetFileName(file)}));
                }finally{if(File.Exists(temporary))File.Delete(temporary);}
            }
            return result;
        }finally{gate.Release();}
    }
    private static FileStream OpenPrivate(string path,FileMode mode,FileAccess access,FileShare share){
        if(File.Exists(path)&&(File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)throw new InvalidOperationException("State links are not permitted.");
        var options=new FileStreamOptions{Mode=mode,Access=access,Share=share};if(!OperatingSystem.IsWindows())options.UnixCreateMode=UnixFileMode.UserRead|UnixFileMode.UserWrite;
        return new FileStream(path,options);
    }
}
