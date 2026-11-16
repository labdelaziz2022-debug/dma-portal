function assertLocalAdminPassword(env) {
  const password=env.Authentication__SuperAdmin__InitialPassword;
  if(['superadmin12','admin123'].includes(password) && env.Authentication__SuperAdmin__AllowLocalTestPassword==='true')return;
  if(typeof password!=='string'||password.length<14||password.length>128)throw Error('Set your super-admin passphrase (14–128 characters), or explicitly enable the development test password.');
}
module.exports={assertLocalAdminPassword};
