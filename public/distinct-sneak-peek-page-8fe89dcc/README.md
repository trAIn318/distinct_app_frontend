# Sneak peek page for distincthospitalitysolutions.com

One branded page that plays the 9-second silent Mixology Essentials sneak peek in a native video player. No YouTube, no suggested videos, nothing else on the page. Same look as the light Team Distinct email.

Files:
- sneak-peek.html - the page
- sneak-peek/mixology-essentials-sneak-peek.mp4 - the video, 129 KB
- sneak-peek/bartender-poster.jpg - the image shown before someone taps play

Install on Vercel:
1. In your website project, copy sneak-peek.html into the public folder, and copy the sneak-peek folder (with the video and poster inside it) into the same public folder. The html file and the folder must end up side by side.
2. Deploy the way you normally do.
3. On your phone, open https://www.distincthospitalitysolutions.com/sneak-peek.html and tap play once to check it.

Why the address ends in .html: Next.js serves files from the public folder at the site root exactly as they are named (the Next.js docs give public/avatars/me.png being viewable at /avatars/me.png, and static .html files in public are supported). A shorter address without the file name is not guaranteed, so this package uses the explicit file name.

The page loads its video and poster from the sneak-peek folder next to it, which is why the folder and the html file must stay in the same place.

Want a different address? Rename sneak-peek.html before copying, for example preview.html, and the address changes to match. Keep the sneak-peek folder name unchanged, or the page will not find the video. If the site already has a page named sneak-peek.html, pick a different file name.

If your project has no public folder: the site needs to serve sneak-peek.html at the web root with the sneak-peek folder beside it. Upload both wherever your site serves static files and the address works the same way.

After it is live, send the link back. It will be checked on a phone-sized screen, and only then can the email's "Watch the sneak peek" button point to it. The button stays inactive until the live page is verified.
