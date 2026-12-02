# Put AUTO FIRE online — free, close to Nigeria

**Recommended host: Oracle Cloud "Always Free", region South Africa (Johannesburg).**
- Free forever. The free server (4 CPU cores, 24 GB memory) can run many matches at once, so hundreds of players.
- Johannesburg is the closest free data centre to Nigeria (lower lag than Europe/US).
- Oracle asks for a bank card **only to confirm you are a real person**. "Always Free" resources are not charged. Do NOT click "Upgrade to paid".

You will also get a free web address from **DuckDNS** (like `autofirenaija.duckdns.org`) and a free padlock (HTTPS) from **Caddy**. HTTPS is required for voice chat and "Install app".

---

## Step 1 — Create the accounts (you do this, ~15 min)
1. Go to **oracle.com/cloud/free**, then **Start for free**. Choose **Home Region: South Africa Central (Johannesburg)**. The home region can't be changed later.
2. Go to **duckdns.org** and sign in (Google / GitHub). Create a sub-domain, e.g. `autofirenaija`. Keep the page open; you'll paste the server IP there.

## Step 2 — Create the free server (~10 min)
In the Oracle console: **Compute → Instances → Create instance**
- Image: **Canonical Ubuntu 24.04**
- Shape: **Ampere → VM.Standard.A1.Flex**, 4 OCPU, 24 GB memory (all inside Always Free)
- SSH keys: **Generate a key pair** and **download the private key** (keep it safe)
- Click **Create**, then copy the **Public IP address** when it's running.

Open the game ports: **Instance → Subnet → Default Security List → Add Ingress Rules**
- Source `0.0.0.0/0`, TCP, destination port **80**
- Source `0.0.0.0/0`, TCP, destination port **443**

On **duckdns.org**: paste the Public IP into your sub-domain and click **update ip**.

## Step 3 — Install and start the game (~10 min)
From your PC (PowerShell), connect to the server:
```
ssh -i path\to\your-private.key ubuntu@YOUR_PUBLIC_IP
```
Then run these commands on the server:
```
sudo apt-get update && sudo apt-get install -y docker.io docker-compose-v2 git
sudo usermod -aG docker ubuntu && newgrp docker
sudo iptables -I INPUT 6 -p tcp --dport 80 -j ACCEPT && sudo iptables -I INPUT 6 -p tcp --dport 443 -j ACCEPT && sudo netfilter-persistent save
```
Copy the game to the server (run this **on your PC** in PowerShell, from your **Documents** folder, which contains `auto fire`):
```
scp -i path\to\your-private.key -r "auto fire" ubuntu@YOUR_PUBLIC_IP:~/autofire
```
Start it (on the server):
```
cd ~/autofire && DOMAIN=autofirenaija.duckdns.org docker compose up -d --build
```
After a minute, open **https://autofirenaija.duckdns.org** on any phone. 🎉

## Updating the game later
Copy the folder again with `scp`, then on the server: `cd ~/autofire && DOMAIN=autofirenaija.duckdns.org docker compose up -d --build`

## Checking it's healthy
`https://autofirenaija.duckdns.org/healthz` shows how many matches and players are online.

## Easier (but weaker) free alternative: Render.com
No card needed, but the server is in Europe (more lag from Nigeria), is small (fewer players), and sleeps when nobody plays (first load ~30 s).
Push this folder to GitHub, then on render.com: **New → Web Service → your repo → Runtime: Docker → Instance: Free**. Render gives HTTPS automatically.

## Notes
- **Voice chat on strict networks:** most players connect directly. Some office/hotel networks block it and need a "TURN" relay. We can add one to this same server later.
- **Growing big:** one free server handles hundreds of players. For thousands, we'd run several game servers and send players to the closest one.
