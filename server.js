require('dotenv').config();
const express = require('express');
const path = require('path');
const crypto = require('crypto');
const { GoogleAuth } = require('google-auth-library');
const nodemailer = require('nodemailer');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));
app.use(express.static(path.join(__dirname, 'public')));

const spreadsheetId = process.env.GOOGLE_SHEET_ID;
const tab = process.env.GOOGLE_SHEET_TAB || 'Camp Registrations';
const auth = new GoogleAuth({ scopes: [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/devstorage.read_write'
] });
const packingOptions = [
  'Sleeping bag, pillow, blanket and air mattress',
  'Toiletries (toothpaste, shower soap, floss, etc.)',
  'Outdoor/warm clothes',
  'Towel',
  'Swimsuit',
  'Bug repellent spray',
  'Sunscreen',
  'Camping accessories (shoes, flashlight, extra towels, etc.)'
];
const columns = ['Registration ID','Submitted At','Registration Type','Camper Name','Camper Age','Chaperone Name','Email','Phone','Street Address','City','State','ZIP Code','Emergency Name','Emergency Phone','AYF Member','AYF Chapter','Wants Shirt','Shirt Size','Counselor Interest','Notes','Payment Status','Bringing All Listed Items?','Agreed to All Rules?'];
const clean = (value, max=300) => String(value ?? '').trim().slice(0,max);
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
}[char]));
// Avoid formulas injected into Sheets by registrant-provided text.
const safeCell = value => /^[=+@\-\t\r]/.test(String(value)) ? "'" + value : value;
const sheetUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values`;
const sheetTabName = "'" + tab.replace(/'/g,"''") + "'";

async function ensureSheetHeaders(client) {
  const headerRange = encodeURIComponent(`${sheetTabName}!A1:W1`);
  const response = await client.request({url:`${sheetUrl}/${headerRange}`,method:'GET'});
  const existing = response.data?.values?.[0] || [];
  if (!existing.some(value => String(value ?? '').trim())) {
    await client.request({
      url:`${sheetUrl}/${headerRange}?valueInputOption=RAW`, method:'PUT',
      data:{values:[columns]}
    });
    return;
  }

  // Add only two summary columns after the original A:U registration fields.
  const summaryRange = encodeURIComponent(`${sheetTabName}!V1:W1`);
  await client.request({
    url:`${sheetUrl}/${summaryRange}?valueInputOption=RAW`, method:'PUT',
    data:{values:[columns.slice(21)]}
  });
}


// Hero photos use Google Cloud Storage in production (PHOTO_BUCKET set).
// Without PHOTO_BUCKET, local development keeps using public/hero-photos.
const fs=require('fs');
const photoDir=path.join(__dirname,'public','hero-photos');
fs.mkdirSync(photoDir,{recursive:true});
const photoBucket=process.env.PHOTO_BUCKET;
const photoPassword=process.env.PHOTO_ADMIN_PASSWORD;
const photoNamePattern=/^[a-f0-9-]{36}\.(jpg|png|webp)$/;
const photoMimeTypes={jpg:'image/jpeg',png:'image/png',webp:'image/webp'};
const photoAuth=(req,res,next)=>{
 const supplied=req.get('x-photo-admin-password')||'';
 if(!photoPassword || !supplied || supplied!==photoPassword)return res.status(403).json({error:'Incorrect photo admin password or PHOTO_ADMIN_PASSWORD is not configured.'});
 next();
};
const storageBucketUrl=()=>`https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(photoBucket)}/o`;

app.get('/api/hero-photos',async(_req,res)=>{
 try{
  let names;
  if(photoBucket){
   const client=await auth.getClient();
   const response=await client.request({url:`${storageBucketUrl()}?maxResults=1000`,method:'GET'});
   names=(response.data?.items||[]).map(item=>item.name).filter(name=>photoNamePattern.test(name)).sort();
  }else{
   names=fs.readdirSync(photoDir).filter(name=>photoNamePattern.test(name)).sort();
  }
  res.set('Cache-Control','no-store').json(names.map(name=>({name,url:'/hero-photos/'+encodeURIComponent(name)})));
 }catch(err){
  console.error('Hero photo list failure:',err.message);
  res.status(503).json({error:'Photos could not be loaded.'});
 }
});

// Public slideshow reads go through this endpoint, so the bucket can stay private.
app.get('/hero-photos/:name',async(req,res)=>{
 const name=req.params.name;
 if(!photoBucket || !photoNamePattern.test(name))return res.sendStatus(404);
 try{
  const client=await auth.getClient();
  const objectUrl=`${storageBucketUrl()}/${encodeURIComponent(name)}?alt=media`;
  const response=await client.request({url:objectUrl,method:'GET',responseType:'stream'});
  const ext=name.slice(name.lastIndexOf('.')+1);
  res.set('Content-Type',photoMimeTypes[ext]);
  res.set('Cache-Control','public, max-age=3600');
  response.data.on('error',()=>res.destroy());
  response.data.pipe(res);
 }catch(err){
  if(err.response?.status===404)return res.sendStatus(404);
  console.error('Hero photo read failure:',err.message);
  res.sendStatus(503);
 }
});

app.post('/api/hero-photos',photoAuth,express.raw({type:['image/jpeg','image/png','image/webp'],limit:'8mb'}),async(req,res)=>{
 const b=req.body;
 if(!Buffer.isBuffer(b)||!b.length)return res.status(400).json({error:'Please upload a JPG, PNG, or WebP image (maximum 8 MB).'});
 const jpg=b.length>=3&&b[0]===0xff&&b[1]===0xd8&&b[2]===0xff;
 const png=b.length>=8&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
 const webp=b.length>=12&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP';
 const ext=jpg?'jpg':png?'png':webp?'webp':null;
 if(!ext)return res.status(400).json({error:'File is not a supported image.'});
 const name=crypto.randomUUID()+'.'+ext;
 try{
  if(photoBucket){
   const client=await auth.getClient();
   const url=`https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(photoBucket)}/o?uploadType=media&name=${encodeURIComponent(name)}`;
   await client.request({url,method:'POST',headers:{'Content-Type':photoMimeTypes[ext]},data:b});
  }else{
   fs.writeFileSync(path.join(photoDir,name),b,{flag:'wx'});
  }
  res.status(201).json({name,url:'/hero-photos/'+encodeURIComponent(name)});
 }catch(err){
  console.error('Hero photo upload failure:',err.message);
  res.status(503).json({error:'Photo could not be saved.'});
 }
});

app.delete('/api/hero-photos/:name',photoAuth,async(req,res)=>{
 const name=req.params.name;
 if(!photoNamePattern.test(name))return res.status(400).json({error:'Invalid photo name'});
 try{
  if(photoBucket){
   const client=await auth.getClient();
   await client.request({url:`${storageBucketUrl()}/${encodeURIComponent(name)}`,method:'DELETE'});
  }else{
   fs.unlinkSync(path.join(photoDir,name));
  }
  res.json({ok:true});
 }catch(err){
  if(err.code==='ENOENT'||err.response?.status===404)return res.status(404).json({error:'Photo not found'});
  console.error('Hero photo delete failure:',err.message);
  res.status(503).json({error:'Photo could not be deleted.'});
 }
});

app.get('/api/health', (_req,res) => res.json({ok:true, configured:!!spreadsheetId}));
app.post('/api/registrations/camp', async (req,res) => {
  if (!spreadsheetId) return res.status(503).json({error:'Registration storage is not configured yet.'});
  const b=req.body || {};
  const type=clean(b.campType,30), name=clean(b.camperName), email=clean(b.email), age=Number(b.camperAge);
  if (!['regular','child','chaperone'].includes(type) || !name || !Number.isInteger(age) || age<0 || age>110 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !clean(b.phone) || !clean(b.streetAddress) || !clean(b.city) || !/^[a-z]{2}$/i.test(clean(b.state)) || !/^\d{5}(-\d{4})?$/.test(clean(b.zipCode)) || !clean(b.emergencyName) || !clean(b.emergencyPhone) || !['yes','no'].includes(b.inAyf) || !['yes','no'].includes(b.wantsShirt)) return res.status(400).json({error:'Please complete all required registration fields.'});
  if ((type==='chaperone' && !clean(b.chaperoneName)) || (b.inAyf==='yes' && !clean(b.ayfChapter)) || (b.wantsShirt==='yes' && !clean(b.shirtSize)) || (age>=18 && !['yes','no'].includes(b.counselorInterest))) return res.status(400).json({error:'Please complete the additional required fields.'});
  const allowedPackingItems = new Set(packingOptions);
  const packingItems = Array.isArray(b.packingItems) ? b.packingItems.filter(item => allowedPackingItems.has(item)) : [];
  const bringingAllItems = packingOptions.every(item => packingItems.includes(item));
  const agreedToAllRules = b.agreesToParksRules === true && b.agreesToCampConduct === true && b.agreesToGoodAttitude === true;
  const id='AYF-'+crypto.randomUUID().slice(0,8).toUpperCase();
  const row=[id,new Date().toLocaleString("en-US", {
  timeZone: "America/Chicago",
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true
  }),type,name,age,clean(b.chaperoneName),email,clean(b.phone),clean(b.streetAddress),clean(b.city),clean(b.state).toUpperCase(),clean(b.zipCode),clean(b.emergencyName),clean(b.emergencyPhone),b.inAyf,clean(b.ayfChapter),b.wantsShirt,clean(b.shirtSize),clean(b.counselorInterest),clean(b.notes,2000),'Pending',bringingAllItems ? 'Yes' : 'No',agreedToAllRules ? 'Yes' : 'No'];
  try {
    const client=await auth.getClient();
    await ensureSheetHeaders(client);
    const range=encodeURIComponent(`${sheetTabName}!A:W`);
    const url=`${sheetUrl}/${range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`;
    const response=await client.request({url,method:'POST',data:{values:[row.map(safeCell)]}});
    if (!response.data?.updates?.updatedRows) throw new Error('No row appended');

    // Send the confirmation after Sheets confirms the registration. Email problems
    // should not undo a registration that has already been saved.
    let emailSent = false;
    if (process.env.EMAIL_USER && process.env.EMAIL_APP_PASSWORD) {
      const typeLabels = {
        regular: 'Regular Camper',
        child: 'Camper Under 13',
        chaperone: 'Child with Chaperone'
      };
      const prices = { regular: 100, child: 50, chaperone: 100 };
      const amount = prices[type];
      const yesNo = value => value === 'yes' ? 'Yes' : 'No';
      const zelleDetails = 'ayfhoustonzelle@gmail.com';
      const packingList = packingOptions.map(item =>
        `- [${packingItems.includes(item) ? 'x' : ' '}] ${item}`
      ).join('\n');
      const packingListHtml = packingOptions.map(item =>
        `<li>${packingItems.includes(item) ? '☑' : '☐'} ${escapeHtml(item)}</li>`
      ).join('');

      const emailText = `AYF HOUSTON CAMPOUT REGISTRATION\n\n` +
        `Hi ${name},\n\n` +
        `Thanks for registering! Here is a copy of the information you submitted.\n\n` +
        `REGISTRATION\n` +
        `Registration type: ${typeLabels[type]}\n` +
        `PAYMENT REMINDER\n` +
        `Amount due: $${amount}\n` +
        `Please pay $${amount} via Zelle to ${zelleDetails}, or bring $${amount} in cash with you.\n\n` +
        `Camper name: ${name}\n` +
        `Camper age: ${age}\n` +
        `Chaperone name: ${clean(b.chaperoneName) || 'Not provided'}\n\n` +
        `CONTACT AND ADDRESS\n` +
        `Parent/guardian email: ${email}\n` +
        `Phone: ${clean(b.phone)}\n` +
        `Street address: ${clean(b.streetAddress)}\n` +
        `City: ${clean(b.city)}\n` +
        `State: ${clean(b.state).toUpperCase()}\n` +
        `ZIP code: ${clean(b.zipCode)}\n\n` +
        `EMERGENCY CONTACT\n` +
        `Name: ${clean(b.emergencyName)}\n` +
        `Phone: ${clean(b.emergencyPhone)}\n\n` +
        `CAMP DETAILS\n` +
        `Currently in AYF: ${yesNo(b.inAyf)}\n` +
        `AYF chapter: ${clean(b.ayfChapter) || 'Not provided'}\n` +
        `Camp T-shirt: ${yesNo(b.wantsShirt)}\n` +
        `T-shirt size: ${clean(b.shirtSize) || 'Not requested'}\n` +
        `Interested in being a counselor: ${clean(b.counselorInterest) ? yesNo(b.counselorInterest) : 'Not applicable'}\n` +
        `Allergies, dietary needs, medical notes, or other information: ${clean(b.notes, 2000) || 'None provided'}\n\n` +
        `ITEMS TO BRING\n${packingList}\n\n` +
        `RULES AND AGREEMENTS\n` +
        `Agreed to Texas Parks & Wildlife rules: ${b.agreesToParksRules === true ? 'Yes' : 'No'}\n` +
        `Agreed to camp conduct and responsibility for damages: ${b.agreesToCampConduct === true ? 'Yes' : 'No'}\n` +
        `Agreed to have a good attitude: ${b.agreesToGoodAttitude === true ? 'Yes' : 'No'}\n\n` +
        `Camp dates: March 12–14, 2027\n` +
        `Location: TBD\n\n` +
        `If you need to update your registration, contact ayfhouston@gmail.com.\n\n` +
        `We look forward to seeing you!\n\nAYF Houston`;

      const emailHtml = `<!doctype html><html><body style="margin:0;padding:24px;background:#f5f5f5;font-family:Arial,sans-serif;color:#242424;line-height:1.5;">
        <div style="max-width:640px;margin:0 auto;background:#ffffff;padding:28px;border-radius:10px;">
          <h1 style="margin:0 0 16px;color:#9e3158;font-size:24px;">AYF Houston Campout Registration</h1>
          <p>Hi ${escapeHtml(name)},</p>
          <p>Thanks for registering! Here is a copy of the information you submitted.</p>
          <div style="margin:22px 0;padding:20px;background:#fff1f5;border:2px solid #c94f78;border-radius:8px;">
            <h2 style="margin:0 0 8px;color:#8f2349;font-size:20px;">Payment Reminder</h2>
            <p style="margin:0 0 8px;font-size:22px;font-weight:bold;color:#8f2349;">Amount due: $${amount}</p>
            <p style="margin:0;">Please pay <strong>$${amount}</strong> via Zelle to ${escapeHtml(zelleDetails)}, or bring <strong>$${amount} in cash</strong> with you.</p>
          </div>
          <h2 style="font-size:17px;margin:24px 0 8px;">Registration</h2>
          <p><strong>Registration type:</strong> ${escapeHtml(typeLabels[type])}<br>
          <strong>Camper name:</strong> ${escapeHtml(name)}<br>
          <strong>Camper age:</strong> ${escapeHtml(age)}<br>
          <strong>Chaperone name:</strong> ${escapeHtml(clean(b.chaperoneName) || 'Not provided')}</p>
          <h2 style="font-size:17px;margin:24px 0 8px;">Contact and address</h2>
          <p><strong>Parent/guardian email:</strong> ${escapeHtml(email)}<br>
          <strong>Phone:</strong> ${escapeHtml(clean(b.phone))}<br>
          <strong>Street address:</strong> ${escapeHtml(clean(b.streetAddress))}<br>
          <strong>City:</strong> ${escapeHtml(clean(b.city))}<br>
          <strong>State:</strong> ${escapeHtml(clean(b.state).toUpperCase())}<br>
          <strong>ZIP code:</strong> ${escapeHtml(clean(b.zipCode))}</p>
          <h2 style="font-size:17px;margin:24px 0 8px;">Emergency contact</h2>
          <p><strong>Name:</strong> ${escapeHtml(clean(b.emergencyName))}<br>
          <strong>Phone:</strong> ${escapeHtml(clean(b.emergencyPhone))}</p>
          <h2 style="font-size:17px;margin:24px 0 8px;">Camp details</h2>
          <p><strong>Currently in AYF:</strong> ${yesNo(b.inAyf)}<br>
          <strong>AYF chapter:</strong> ${escapeHtml(clean(b.ayfChapter) || 'Not provided')}<br>
          <strong>Camp T-shirt:</strong> ${yesNo(b.wantsShirt)}<br>
          <strong>T-shirt size:</strong> ${escapeHtml(clean(b.shirtSize) || 'Not requested')}<br>
          <strong>Interested in being a counselor:</strong> ${clean(b.counselorInterest) ? yesNo(b.counselorInterest) : 'Not applicable'}<br>
          <strong>Allergies, dietary needs, medical notes, or other information:</strong> ${escapeHtml(clean(b.notes, 2000) || 'None provided')}</p>
          <h2 style="font-size:17px;margin:24px 0 8px;">Items to bring</h2>
          <ul>${packingListHtml}</ul>
          <h2 style="font-size:17px;margin:24px 0 8px;">Rules and agreements</h2>
          <p><strong>Texas Parks &amp; Wildlife rules:</strong> ${b.agreesToParksRules === true ? 'Agreed' : 'Not agreed'}<br>
          <strong>Camp conduct and responsibility for damages:</strong> ${b.agreesToCampConduct === true ? 'Agreed' : 'Not agreed'}<br>
          <strong>Good attitude:</strong> ${b.agreesToGoodAttitude === true ? 'Agreed' : 'Not agreed'}</p>
          <p><strong>Camp dates:</strong> March 12–14, 2027<br>
          <strong>Location:</strong> TBD</p>
          <p>If you need to update your registration, contact <a href="mailto:ayfhouston@gmail.com">ayfhouston@gmail.com</a>.</p>
          <p>We look forward to seeing you!<br><strong>AYF Houston</strong></p>
        </div>
      </body></html>`;

      try {
        const mailer = nodemailer.createTransport({
          service: 'gmail',
          auth: {
            user: process.env.EMAIL_USER,
            pass: process.env.EMAIL_APP_PASSWORD
          }
        });
        await mailer.sendMail({
          from: `AYF Houston <${process.env.EMAIL_USER}>`,
          to: email,
          subject: 'AYF Houston Campout registration received',
          text: emailText,
          html: emailHtml
        });
        emailSent = true;
      } catch (mailError) {
        console.error('Registration confirmation email failure:', mailError.message);
      }
    }

    return res.status(201).json({message:'Camp registration saved.',id,emailSent});
  } catch (err) {
    console.error('Google Sheets registration failure:', {
      message: err.message,
      status: err.response?.status,
      details: err.response?.data?.error?.message || err.response?.data || null,
      spreadsheetTab: tab
    });
    return res.status(503).json({error:'Registration could not be confirmed. Please contact the organizers before resubmitting.'});
  }
});
app.get('/',(_req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));
const port=Number(process.env.PORT||3000);
app.listen(port,()=>console.log(`AYF camp website: http://localhost:${port}`));