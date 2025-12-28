import express from "express";
import axios from "axios";
import * as cheerio from "cheerio";
import fs from "fs";
import path from "path";
import dotenv from "dotenv";

dotenv.config();
const app = express();
const PORT = 5000;

const API_KEY = process.env.SERP_API_KEY; // Add your SerpAPI Key in .env
const AUTHOR_ID = "duxe2lkAAAAJ";
const BASE_SERPAPI_URL = "https://serpapi.com/search.json";

// Function to convert publication date to structured day/month/year
function parseDate(dateString) {
  if (!dateString) return { day: null, month: null, year: null };

  const parts = dateString.split(/[-/ ]/).map((p) => p.trim());
  let year = null, month = null, day = null;

  if (parts.length === 3) {
    [year, month, day] = parts;
  } else if (parts.length === 2) {
    [year, month] = parts;
  } else {
    [year] = parts;
  }
  return { day, month, year };
}

// Function to auto-generate tags from title
function generateTags(title) {
  if (!title) return ["research", "blog"];
  const baseTags = ["research", "blog", "dr", "sunder"];
  const keywords = title
    .toLowerCase()
    .replace(/[^a-zA-Z0-9 ]/g, "")
    .split(" ")
    .filter((word) => word.length > 3);
  return Array.from(new Set([...baseTags, ...keywords]));
}

// Function to scrape detailed article info
async function scrapeArticleDetails(citationId) {
  const url = `https://scholar.google.com/citations?view_op=view_citation&hl=en&user=${AUTHOR_ID}&citation_for_view=${citationId}`;

  try {
    const { data } = await axios.get(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
    });

    const $ = cheerio.load(data);
    const title = $("#gsc_oci_title").text().trim();

    const fields = {};
    $("#gsc_oci_table .gsc_oci_field").each((i, el) => {
      const field = $(el).text().trim();
      const value = $(el).next(".gsc_oci_value").text().trim();
      fields[field] = value;
    });

    const date = fields["Publication date"] || fields["Published"] || null;
    const parsedDate = parseDate(date);

    return {
      title,
      createdDate: parsedDate,
      tag: generateTags(title),
      description: fields["Description"] || "No description available.",
      authors: fields["Authors"] || "Not available",
      journal: fields["Journal"] || "Not available",
      volume: fields["Volume"] || null,
      issue: fields["Issue"] || null,
      pages: fields["Pages"] || null,
      publisher: fields["Publisher"] || "Not available",
      imageUrl:
        "https://images.unsplash.com/photo-1617050318658-a9a3175e34cb?auto=format&fit=crop&w=600&q=80",
      content: [],
      link: url,
    };
  } catch (error) {
    console.error(`❌ Error scraping article ${citationId}:`, error.message);
    return null;
  }
}

// Fetch all articles and save them in a JSON file
app.get("/generate-json", async (req, res) => {
  try {
    console.log("Fetching article list from SerpAPI...");

    // Step 1: Fetch articles list from SerpAPI
    const serpApiUrl = `${BASE_SERPAPI_URL}?engine=google_scholar_author&author_id=${AUTHOR_ID}&api_key=${API_KEY}`;
    const serpResponse = await axios.get(serpApiUrl);

    if (!serpResponse.data.articles || serpResponse.data.articles.length === 0) {
      return res.status(404).json({ error: "No articles found" });
    }

    const articles = serpResponse.data.articles;
    console.log(`Found ${articles.length} articles. Fetching details...`);

    // Step 2: Scrape details for each article
    const blogs = [];
    for (const article of articles) {
      console.log(`🔍 Scraping: ${article.title}`);
      const details = await scrapeArticleDetails(article.citation_id);
      if (details) blogs.push(details);
      await new Promise((resolve) => setTimeout(resolve, 1000)); // avoid Google blocking
    }

    // Step 3: Save to JSON file
    const outputPath = path.join(process.cwd(), "articles.json");
    fs.writeFileSync(outputPath, JSON.stringify({ blogs }, null, 2));

    console.log(`✅ Articles saved to ${outputPath}`);
    res.json({ message: "JSON file generated successfully", total: blogs.length, path: outputPath });
  } catch (error) {
    console.error("❌ Error generating JSON:", error.message);
    res.status(500).json({ error: "Failed to generate JSON file" });
  }
});

app.listen(PORT, () => {
  console.log(`🚀 Server running at http://localhost:${PORT}`);
});
