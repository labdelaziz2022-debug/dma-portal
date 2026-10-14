using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
namespace DmaPortal.Api;

/// <summary>Application-scoped LDAPS trust from public CA files; never changes Windows trust stores.</summary>
public sealed class LdapCertificateTrust : IDisposable {
    private readonly List<X509Certificate2> certificates=[];
    private readonly X509Certificate2Collection roots=[];
    private readonly X509Certificate2Collection intermediates=[];
    private LdapCertificateTrust() { }
    public static LdapCertificateTrust Load(string folder) {
        var trust=new LdapCertificateTrust();
        try {
            if(!Path.IsPathFullyQualified(folder)||!Directory.Exists(folder))throw new InvalidOperationException("Configure an existing absolute LDAPS certificate-folder path.");
            var files=Directory.EnumerateFiles(folder).Where(f=>new[]{".cer",".crt",".pem"}.Contains(Path.GetExtension(f),StringComparer.OrdinalIgnoreCase)).ToArray();
            if(files.Length is <1 or >64)throw new InvalidOperationException("The LDAPS certificate folder must contain 1–64 public CA certificate files.");
            foreach(var file in files) {
                try {
                if(new FileInfo(file).Length is <1 or >1048576)throw new InvalidOperationException("Invalid CA certificate file size.");
                var bytes=File.ReadAllBytes(file);
                if(bytes.Length is <1 or >1048576)throw new InvalidOperationException("Invalid CA certificate file size.");
                var text=System.Text.Encoding.ASCII.GetString(bytes);
                if(text.Contains("PRIVATE KEY",StringComparison.Ordinal))throw new InvalidOperationException("The LDAPS folder accepts public CA certificates only.");
                if(text.Contains("-----BEGIN CERTIFICATE-----",StringComparison.Ordinal)) {
                    var bundle=new X509Certificate2Collection();
                    bundle.ImportFromPem(text);
                    if(bundle.Count==0)throw new InvalidOperationException("Empty PEM certificate bundle.");
                    try{foreach(var certificate in bundle)trust.Add(certificate);}
                    catch{foreach(var certificate in bundle)certificate.Dispose();throw;}
                }else trust.Add(X509CertificateLoader.LoadCertificate(bytes));
                }catch(Exception error) when(error is InvalidOperationException or CryptographicException) {
                    throw new InvalidOperationException($"Invalid AD CA file {Path.GetFileName(file)}: {error.Message}",error);
                }
            }
            if(trust.roots.Count==0)throw new InvalidOperationException("Include at least one self-issued root CA certificate in the LDAPS folder.");
            return trust;
        }catch {trust.Dispose();throw;}
    }
    private void Add(X509Certificate2 certificate) {
        certificates.Add(certificate);
        if(certificates.Count>64||certificate.HasPrivateKey||certificate.Extensions.OfType<X509BasicConstraintsExtension>().FirstOrDefault()?.CertificateAuthority!=true)throw new InvalidOperationException("Only public CA certificates are accepted; maximum 64 certificates.");
        if(certificate.SubjectName.RawData.AsSpan().SequenceEqual(certificate.IssuerName.RawData))roots.Add(certificate);else intermediates.Add(certificate);
    }
    public bool Validate(X509Certificate2 server,string hostname) {
        try {
            if(!server.MatchesHostname(hostname))return false;
            if(!server.Extensions.OfType<X509EnhancedKeyUsageExtension>().Any(e=>e.EnhancedKeyUsages.Cast<Oid>().Any(oid=>oid.Value=="1.3.6.1.5.5.7.3.1")))return false;
            using var chain=new X509Chain();
            chain.ChainPolicy.TrustMode=X509ChainTrustMode.CustomRootTrust;
            chain.ChainPolicy.CustomTrustStore.AddRange(roots);
            chain.ChainPolicy.ExtraStore.AddRange(intermediates);
            chain.ChainPolicy.ApplicationPolicy.Add(new Oid("1.3.6.1.5.5.7.3.1"));
            chain.ChainPolicy.RevocationMode=X509RevocationMode.Online;
            chain.ChainPolicy.RevocationFlag=X509RevocationFlag.ExcludeRoot;
            chain.ChainPolicy.UrlRetrievalTimeout=TimeSpan.FromSeconds(3);
            chain.ChainPolicy.VerificationFlags=X509VerificationFlags.NoFlag;
            if(!chain.Build(server))return false;
            // Bind to the exact loaded root, even on platforms with permissive custom-root matching.
            var anchor=chain.ChainElements[^1].Certificate;
            return roots.Cast<X509Certificate2>().Any(root=>CryptographicOperations.FixedTimeEquals(root.RawData,anchor.RawData));
        }catch(CryptographicException){return false;}
        catch(ArgumentException){return false;}
    }
    public void Dispose(){foreach(var certificate in certificates)certificate.Dispose();certificates.Clear();roots.Clear();intermediates.Clear();}
}
