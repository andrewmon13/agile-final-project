# Setting up My Brown Noise in your own AWS account

Alexa-hosted skills can no longer be created, so the skill runs in your own AWS
account. For one person's use it costs about **$0.01 a month**:

| Piece | What it does | Cost |
|---|---|---|
| **S3** bucket | Stores the three tracks and your saved tone | ~480 MB, about $0.01/month |
| **CloudFront** | Streams the tracks to your Echo from a permanent HTTPS link | Free tier covers it ($0) |
| **Lambda** | Runs the skill code | Free tier covers it ($0) |

Plan on 30-45 minutes. You'll need:
- `dist/brown-noise-lambda.zip`: the packaged code (Claude sent it to you, or run `scripts/package-lambda.sh`)
- The three tracks: `brown-noise-deep.mp3`, `brown-noise-extradeep.mp3`, `brown-noise-standard.mp3`
- `skill-package/interactionModels/custom/en-US.json` (the voice commands)
- `aws/lambda-s3-policy.json` (a small permissions file)

Keep a text file open to paste four things as you go: the **bucket name**,
the **CloudFront domain**, the **Function URL**, and the **Skill ID**.

---

## Part 1: AWS account and region

1. Go to **aws.amazon.com** and click **Create an AWS Account**. It asks for a
   card, but nothing here goes beyond pennies.
2. Sign in to the **AWS Console**. Accounts on the AWS **free plan** are locked
   to one region (shown in the address bar, e.g. `us-east-2`). That's fine:
   create everything below in that region.
3. Recommended: search for **Billing and Cost Management → Budgets** and create
   a **Zero spend budget** or a $1 monthly budget, so you get an email if
   anything ever costs money.

## Part 2: S3 bucket with the tracks

1. Search for **S3** in the top search bar and open it. Click **Create bucket**.
2. **Bucket name:** something unique, e.g. `brown-noise-yourname-2026` (lowercase,
   no spaces). Write it down.
3. Leave everything else as default, including **Block all public access: ON**.
   The bucket stays private; CloudFront gets its own access in Part 3.
4. Click **Create bucket**.
5. Open the bucket, click **Create folder**, name it `Media`, and create it.
6. Open `Media/`, click **Upload → Add files**, select all three MP3s, and click
   **Upload**. Wait until all three say *Succeeded*.

## Part 3: CloudFront (the streaming link)

1. Search for **CloudFront** and click **Create distribution**.
   (The wizard varies a little over time. If a screen doesn't match, choose the
   option that keeps things simple and free, or send a screenshot to Claude.)
2. If it asks you to choose a **pricing plan**, choose **Free** (or pay-as-you-go,
   whose free tier also covers this).
3. **Origin:** choose **Amazon S3** and pick your bucket from the list.
4. **Origin access:** choose the recommended option that lets CloudFront read a
   **private bucket** ("Allow private S3 bucket access to CloudFront" /
   "Origin access control"). Let it **update the bucket policy** automatically.
   If it shows a policy to copy instead, click **Copy policy**, then go to
   S3 → your bucket → **Permissions → Bucket policy → Edit**, paste it, and save.
5. **Security / WAF:** choose **do not enable** (WAF costs money and isn't needed).
6. Leave other settings as default and click **Create distribution**.
7. Copy the **distribution domain name**, which looks like `d1234abcdef.cloudfront.net`.
   Write it down.
8. Wait until **Last modified** shows a date instead of *Deploying* (about 5 minutes).
9. **Test it:** open `https://d1234abcdef.cloudfront.net/Media/brown-noise-deep.mp3`
   (with your domain) in your browser. It should start playing brown noise.
   If you get *Access Denied*, the bucket policy from step 4 didn't get saved.

## Part 4: Lambda (the skill's code)

Create the function in the **same region as your bucket**. On the AWS free plan
that's the only region you can use (e.g. **Ohio, us-east-2**), and that's fine:
Alexa reaches the function through a secure web address (a *Function URL*).

1. Search for **Lambda**, then click **Create function**.
   - **Author from scratch**
   - **Function name:** `brown-noise`
   - **Runtime:** **Node.js 22.x** if it's listed, otherwise the default Node.js
   - Leave the rest (it creates a new role with basic permissions). Click **Create function**.
2. **Upload the code:** in the **Code** section, click **Upload from → .zip file**,
   choose `brown-noise-lambda.zip`, and click **Save**.
   Check that **Runtime settings → Handler** says `index.handler`.
3. **Timeout:** click **Configuration → General configuration → Edit**, set
   **Timeout** to **10 sec**, and click **Save**.
4. **Settings:** click **Configuration → Environment variables → Edit**, and add:

   | Key | Value |
   |---|---|
   | `AUDIO_BASE_URL` | `https://<your CloudFront domain>/Media` |
   | `BUCKET_NAME` | your bucket name |
   | `BUCKET_REGION` | your bucket's region, e.g. `us-east-2` |

   Click **Save**. (You'll add one more, `SKILL_ID`, in Part 6.)
5. **Let it remember your tone:** click **Configuration → Permissions** and click
   the **role name** link (it opens IAM). Click **Add permissions → Create inline
   policy → JSON**, paste the contents of `aws/lambda-s3-policy.json`, and
   replace `YOUR-BUCKET-NAME` with your bucket name. Click **Next**, name it
   `brown-noise-prefs`, and click **Create policy**.
6. **Give it a web address:** back on the function, click **Configuration →
   Function URL → Create function URL**. Choose **Auth type: NONE** and click
   **Save**. Copy the **Function URL** (it looks like
   `https://abc123xyz.lambda-url.us-east-2.on.aws/`). Write it down.

   *Auth type NONE is safe here:* the code rejects every request that doesn't
   carry Amazon's signature, isn't fresh, or isn't for your skill.

## Part 5: The Alexa skill

1. Go to **developer.amazon.com/alexa/console/ask**, signed in with the **same
   Amazon account your Echo uses**. Click **Create Skill**.
2. Name: `My Brown Noise`, locale **English (US)**. Experience: **Other**.
   Model: **Custom**. Hosting: **Provision your own**. Template: **Start from
   Scratch**. Create it.
3. **Build → Interfaces:** turn on **Audio Player** and click **Save**.
4. **Build → Interaction Model → JSON Editor:** replace everything with the
   contents of `en-US.json`, then click **Save**.

## Part 6: Connect Alexa and Lambda

1. **Alexa console → Build → Endpoint:** choose **HTTPS**.
   - **Default Region:** paste your **Function URL**.
   - In the certificate dropdown under it, choose **"My development endpoint is a
     sub-domain of a domain that has a wildcard certificate from a certificate
     authority"**.
   - Click **Save**.
2. At the top of the same Endpoint page, copy **Your Skill ID** (`amzn1.ask.skill....`).
3. **Lambda → Configuration → Environment variables → Edit:** add
   `SKILL_ID` = the Skill ID you just copied. Click **Save**.
4. **Alexa console → Interaction Model:** click **Build skill** and wait for
   *Build Successful*.

*(If your AWS account can use us-east-1, you could instead add an "Alexa Skills
Kit" trigger to the Lambda and use the AWS Lambda ARN endpoint option. Either
way works; the code handles both.)*

## Part 7: Test and add to your routine

1. **Test** tab: switch **Off → Development**.
2. On your Echo: **"Alexa, open my brown noise."** Then try
   **"Alexa, ask my brown noise to play extra deep"** and **"Alexa, stop."**
3. In the Alexa app: **More → Routines**, open your goodnight routine, and tap
   **Add action → Skills → Your Skills → My Brown Noise**. (Not listed? Use
   **Customized** and type `open my brown noise`.) Keep whatever shuts it off now.

## Troubleshooting

- **Alexa can't find the skill:** check that the Test tab says **Development** and
  that the Echo uses the same Amazon account with its language set to English (US).
- **"Sorry, I couldn't start the brown noise":** check the `AUDIO_BASE_URL` value
  (it needs `https://` and must end in `/Media`), and that the test link in Part 3
  plays in your browser.
- **It starts, then stops right away:** usually the file names don't match exactly.
- **"There was a problem with the requested skill's response":** check that the
  `SKILL_ID` variable exactly matches the Skill ID, and that the endpoint is the
  Function URL with the *wildcard certificate* option selected.
- **Anything else:** in Lambda → **Monitor → View CloudWatch logs**, open the latest
  log stream, and paste the error to Claude.
