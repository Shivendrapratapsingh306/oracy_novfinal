# Oracy ko Windows pe kaise chalayein (simple guide)

Bas 4 cheezein karni hain. Ek baar setup, phir har baar sirf 2 file double-click.

---

## Step 0: Ye 3 software install karo (sirf pehli baar)

| Software | Kahan se | Dhyan rakho |
|---|---|---|
| **Python 3.12** | https://www.python.org/downloads/ | Install karte waqt **"Add python.exe to PATH"** ✅ tick karna |
| **Node.js (LTS)** | https://nodejs.org | Normal "Next, Next" install |
| **MongoDB Community Server** | https://www.mongodb.com/try/download/community | "Complete" choose karo, aur **"Install MongoD as a Service"** ✅ tick rehne do. Isse MongoDB apne aap chalta rahega. |

Ya PowerShell me ye 3 command chala do (same kaam):

```powershell
winget install Python.Python.3.12
winget install OpenJS.NodeJS.LTS
winget install MongoDB.Server
```

Install ke baad **computer restart** kar lo.

**MongoDB chal raha hai ya nahi check karo** (PowerShell me):

```powershell
Get-Service MongoDB
```

`Status` me **Running** aana chahiye. Agar **Stopped** hai to PowerShell ko "Run as administrator" se kholke:

```powershell
Start-Service MongoDB
```

---

## Step 1: Zip nikalo

`oracy-full-project.zip` ko kisi folder me **Extract All** karo, jaise `C:\Oracy`.
Andar `Oracy-main` folder milega.

(Optional: purane folder ka `backend\models_cache` yahan `Oracy-main\backend\` me copy kar do. Nahi kiya to pehli interview pe models khud download ho jayenge.)

---

## Step 2: Setup (sirf pehli baar)

`Oracy-main` folder me **`1-SETUP-ONCE.bat`** pe double-click karo.
Isme 5 se 15 minute lag sakte hain (packages download hote hain). End me "Setup complete" likha aayega.

---

## Step 3: Project chalao (har baar)

1. **`2-START-BACKEND.bat`** double-click → ek black window khulegi. Band mat karna.
2. **`3-START-FRONTEND.bat`** double-click → doosri window khulegi aur browser me website khul jayegi.
   Agar nahi khuli to browser me jao: **http://localhost:3000**

Pehli baar website khulne me 20 se 30 second lag sakte hain.

---

## Step 4: Use karo

1. **http://localhost:3000/signup** pe account banao (password kam se kam 8 characters).
2. Sign up ke baad dashboard khul jayega.
3. Logout karke **http://localhost:3000/login** se dobara login karo.
4. **Practice Interview** (http://localhost:3000/interview) se interview start karo. Camera aur mic ki permission "Allow" karna.

Backend check karne ke liye: **http://127.0.0.1:8000/api/v1/health** pe `"database":"ok"` dikhna chahiye.
Saare API try karne ke liye: **http://127.0.0.1:8000/docs**

Band karna ho to dono black windows close kar do.

---

## Problem aaye to

| Error | Kya karo |
|---|---|
| `'python' is not recognized` | Python dobara install karo, "Add to PATH" tick karke. Phir naya window kholo. |
| `'npm' is not recognized` | Node.js install karo, phir computer restart. |
| Backend window me **"Could not connect to MongoDB"** | MongoDB chal nahi raha. Upar wala `Get-Service MongoDB` / `Start-Service MongoDB` karo. |
| Website pe **"Cannot reach the Oracy server"** | `2-START-BACKEND.bat` wali window chal rahi hai? Uske error padho. |
| **"An account with this email already exists."** | Wo email pehle se registered hai, login karo. |
| **"Incorrect email or password."** | Password galat hai, ya account bana hi nahi. |

Optional (AI resume analysis / AI coaching ke liye): `backend\.env` file Notepad me kholo aur `LLM_API_KEY=` ke aage apni OpenAI key daalo (line ke aage se `#` hata ke). Iske bina bhi project chalega.
