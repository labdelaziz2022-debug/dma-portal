"""Regenerate the public split-UAT architecture attachment (requires reportlab)."""
from pathlib import Path
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
root=Path(__file__).resolve().parents[1];target=root/'other/docs/EFG-ET-Portal-Split-UAT-Architecture.pdf'
styles=getSampleStyleSheet();styles.add(ParagraphStyle(name='PortalTitle',fontName='Helvetica-Bold',fontSize=21,leading=26,textColor=colors.HexColor('#07583b'),spaceAfter=14));styles['BodyText'].fontSize=10;styles['BodyText'].leading=14
p=lambda text:Paragraph(text,styles['BodyText'])
story=[Paragraph('EFG ET Portal',styles['PortalTitle']),Paragraph('OpenShift UAT - frontend/backend split',styles['Heading2']),p('Two deployments / two internal Services / one public HTTPS Route. Three distinct application images; Kerberos helpers reuse the Node reporting image.'),Spacer(1,16)]
rows=[['Corporate browser','HTTPS 443'],['Frontend Route','TLS passthrough to frontend 8443'],['Frontend deployment','React static assets + unprivileged Nginx; 2 replicas / rolling'],['Private backend service','Verified HTTPS 8443; reachable only from frontend pods'],['Backend deployment','.NET 10 API + Node 22 reporting + Kerberos helpers'],['Private backend link','.NET to Node: 127.0.0.1:4001 in the same pod'],['Backend state','One replica / Recreate; private JSON PVC at /data'],['External dependencies','Encrypted SQL, LDAPS, Kerberos, DNS and approved APIs']]
table=Table([[p(a),p(b)]for a,b in rows],colWidths=[155,340]);table.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,0),colors.HexColor('#e3f1e9')),('GRID',(0,0),(-1,-1),.4,colors.HexColor('#c7dcd0')),('VALIGN',(0,0),(-1,-1),'TOP'),('TOPPADDING',(0,0),(-1,-1),9),('BOTTOMPADDING',(0,0),(-1,-1),9)]));story+=[table,Spacer(1,16),Paragraph('Deployment boundaries',styles['Heading2'])]
for text in ['Frontend has no SQL, AD, signing or service-keytab secrets and no persistent volume. It mounts only its TLS key/certificate, public backend trust bundle and temporary storage.','Backend owns authentication/role/desk/audit behavior, operational API settings, encrypted short-lived cache and persistent JSON configuration. Node remains private loopback.','The frontend preserves the public Host and HTTPS origin when proxying API requests. Upstream TLS certificate verification remains enabled. The portal certificate SAN matches the public hostname.','All containers retain restricted non-root, read-only-root security. The public ingress Route targets the frontend only; NetworkPolicies isolate the backend.','DevOps supplies the actual UAT hostname, namespace, reviewed image digests, CA chain, external Secrets, SQL/AD endpoints and storage. Run split preflight and record UAT connectivity/security acceptance before promotion.']:
 story +=[p(text),Spacer(1,8)]
SimpleDocTemplate(str(target),pagesize=A4,rightMargin=48,leftMargin=48,topMargin=40,bottomMargin=36).build(story)
print('Generated public split-UAT architecture attachment.')
