<div align="center">
  <h1>AYF HOUSTON CAMPOUT WEBSITE</h1>
  <p><strong>Campout information, online registration, and photo gallery management</strong></p>
  <p>
    <img src="https://img.shields.io/badge/HTML%2FCSS%2FJavaScript-Frontend-E34F26?style=for-the-badge&logo=html5&logoColor=white" alt="HTML, CSS, and JavaScript">
    <img src="https://img.shields.io/badge/Node.js-22%2B-43853D?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js">
    <img src="https://img.shields.io/badge/Express-Backend-000000?style=for-the-badge&logo=express&logoColor=white" alt="Express">
    <img src="https://img.shields.io/badge/Google_Sheets-Registration_Data-34A853?style=for-the-badge&logo=googlesheets&logoColor=white" alt="Google Sheets">
    <img src="https://img.shields.io/badge/Google_Cloud-Photo_Storage-4285F4?style=for-the-badge&logo=googlecloud&logoColor=white" alt="Google Cloud">
  </p>
</div>

## Project Overview

The AYF Houston Campout Website shares campout information and lets participants submit their registrations online. The site is built with a Node.js and Express backend. Registration records are saved to a private Google Sheet, and optional email settings send confirmation messages after a registration is recorded.

The homepage includes a campout photo slideshow. Organizers can manage slideshow photos through a password-protected photo administration page.

## System Features

### 1) Campout Information and Registration

- View campout information and registration options.
- Submit camper and chaperone details through the online form.
- Collect contact, emergency contact, shirt, and other registration information.
- Validate required fields before saving a registration.

### 2) Google Sheets Registration Storage

- Save submitted registrations to a Google Sheet using the Sheets API.
- Add registration rows only after Google Sheets accepts the submission.
- Keep the spreadsheet private and share it only with authorized organizers.

### 3) Email Confirmations

- Optionally send a registration confirmation email after the sheet entry succeeds.
- Configure the sender with `EMAIL_USER` and `EMAIL_APP_PASSWORD`.
- If email is not configured or sending fails, the registration remains saved in the sheet.

### 4) Campout Photo Gallery

- Display a slideshow of campout photos on the homepage.
- Add or remove photos from the private photo manager at `/photo-admin.html`.
- Require the `PHOTO_ADMIN_PASSWORD` value for photo changes.
- Store photos locally during development or in Google Cloud Storage when `PHOTO_BUCKET` is configured.

### 5) Health Check

The `/api/health` endpoint reports whether the server has a Google Sheet configured.

## Technologies

### Frontend

![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)

### Backend and Integrations

![Node.js](https://img.shields.io/badge/Node.js-43853D?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-000000?style=for-the-badge&logo=express&logoColor=white)
![Google Sheets API](https://img.shields.io/badge/Google_Sheets_API-34A853?style=for-the-badge&logo=googlesheets&logoColor=white)
![Google Cloud Storage](https://img.shields.io/badge/Google_Cloud_Storage-4285F4?style=for-the-badge&logo=googlecloud&logoColor=white)
![Nodemailer](https://img.shields.io/badge/Nodemailer-Email-22A7F0?style=for-the-badge)

## Hosting Locally

### Prerequisites

- Git
- Node.js 22 or newer and npm
- A Google Cloud project with the Google Sheets API enabled
- A Google service account with access to the registration spreadsheet

### Clone the Repository

After creating the GitHub repository, replace `YOUR-USERNAME` with your GitHub username:

```bash
git clone https://github.com/YOUR-USERNAME/ayf-houston-campout-website.git
cd ayf-houston-campout-website/AYFWebsite
```

If you uploaded the contents of `AYFWebsite` directly to the repository root, use `cd ayf-houston-campout-website` instead.

### Configure Google Sheets

1. Create or select a project in [Google Cloud Console](https://console.cloud.google.com/).
2. Enable the Google Sheets API and create a service account.
3. Create a service-account JSON key if permitted by your organization's security policy. Save it in the project as `service-account.json`.
4. Share the registration spreadsheet with the service account's `client_email` and give it Editor access. Keep the spreadsheet private.
5. Create a worksheet tab named `Camp Registrations`. The server can add the column headers when the first row is empty.

### Configure Environment Variables

Install dependencies and copy the example environment file:

```bash
npm ci
cp .env.example .env
```

Edit `.env` and set the spreadsheet ID from its URL, the exact worksheet name, and a strong photo-admin password:

```env
GOOGLE_SHEET_ID=your_spreadsheet_id
GOOGLE_SHEET_TAB=Camp Registrations
GOOGLE_APPLICATION_CREDENTIALS=./service-account.json
PHOTO_BUCKET=
PHOTO_ADMIN_PASSWORD=use-a-long-random-secret
PORT=3000
```

Leave `PHOTO_BUCKET` blank for local photo storage. To use Google Cloud Storage, enter the bucket name and give the service account the required bucket permissions. Email confirmations are optional; add `EMAIL_USER` and `EMAIL_APP_PASSWORD` if you configure the mail account.

> [!IMPORTANT]
> Never commit `.env`, `service-account.json`, spreadsheet credentials, or real registration data to GitHub. These files are excluded by `.gitignore`. Registration records contain personal and emergency-contact information, so restrict spreadsheet access to authorized organizers.

### Start the Application

```bash
npm start
```

Open [http://localhost:3000](http://localhost:3000) to view the website. The photo manager is available at [http://localhost:3000/photo-admin.html](http://localhost:3000/photo-admin.html). For development with automatic server restarts, use `npm run dev`.

## Project Structure

```text
AYFWebsite/
├── api/
│   └── index.js              Deployment entry point
├── public/
│   ├── hero-photos/          Local slideshow photos
│   ├── index.html            Public campout and registration page
│   └── photo-admin.html      Private photo management page
├── server.js                 Express server and API routes
├── package.json              Dependencies and run scripts
├── .env.example              Environment variable template
├── .gitignore                Excludes secrets and installed packages
└── .gcloudignore             Cloud deployment exclusions
```

## Deployment Notes

The app can run on a Node.js host such as Google Cloud Run. Configure environment variables in the hosting service rather than committing a `.env` file. For Cloud Storage photo hosting, set `PHOTO_BUCKET` and grant the service identity access to that bucket.

## Credits

Created for AYF Houston campout registration and information.
