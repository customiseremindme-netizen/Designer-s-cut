<?php
declare(strict_types=1);

namespace Cut\Core;

/** Starting values. Everything here can be changed in the admin panel. */
final class Defaults
{
    public const SETTINGS = [
        'name' => 'Designer’s Cut',
        'tagline' => 'Interactive catalogues, hosted under your own name',
        'logo' => '',
        'accent' => '#0f4d3f',
        'timezone' => 'Asia/Kolkata',
        'currency' => 'INR',
        'contact_email' => '',
        'contact_phone' => '',
        'contact_whatsapp' => '',
        'signup' => 'approval',          // open | approval | closed
        'show_pricing' => true,
        'show_library' => true,
        'index_site' => true,
        'credit_text' => '',              // empty: "Made with {site name}"
        'grace_days' => 7,
        'lapse' => 'pause',               // pause | brand: what happens to catalogues after the grace period
        'mail_driver' => 'php',           // php | smtp | off
        'mail_from' => '',
        'mail_name' => '',
        'smtp_host' => '', 'smtp_port' => 587, 'smtp_user' => '', 'smtp_pass' => '', 'smtp_secure' => 'tls',
        'razorpay_key' => '', 'razorpay_secret' => '', 'razorpay_webhook' => '', 'razorpay_on' => false,
        'upi_id' => '', 'upi_name' => '', 'bank' => '',
        'seller_name' => '', 'seller_address' => '', 'seller_state' => '', 'seller_gstin' => '', 'gst_rate' => 18.0, 'gst_inclusive' => false, 'sac' => '998315', 'invoice_prefix' => 'DC',
        'ga4' => '', 'pixel' => '',
        'max_upload_mb' => 400,
        'viewer' => [],                   // changes to the viewer defaults for new flipbooks
        'content' => [],                  // changes to the website copy
        'home_books' => [],               // uids shown in the home hero, empty: newest public
        'home_parts' => ['zoom', 'shop', 'report', 'notes', 'name'], // what the home page explains below it
        'terms' => '', 'privacy' => '',
    ];

    /** Settings that are never sent back to the browser. */
    public const SECRETS = ['smtp_pass', 'razorpay_secret', 'razorpay_webhook'];

    public const VIEWER = [
        'effect' => 'magazine', 'layout' => 'auto', 'cover' => true, 'direction' => 'ltr', 'speed' => 850,
        'shading' => 1, 'gloss' => true, 'edges' => true, 'corners' => 0, 'peek' => true, 'shadow' => 1, 'hint' => true,
        'background' => ['type' => 'color', 'color' => '#e4e7e3', 'color2' => '#cfd6d1', 'angle' => 160, 'image' => '', 'fit' => 'cover', 'blur' => 0, 'dim' => 0.25, 'pattern' => 'mat'],
        'tone' => 'auto', 'accent' => '', 'panel' => 'light', 'toolbar' => 'split',
        'controls' => ['title' => true, 'search' => true, 'contents' => true, 'thumbs' => true, 'zoom' => true, 'share' => true, 'download' => false, 'print' => true, 'fullscreen' => true, 'sound' => true, 'autoplay' => true, 'arrows' => true, 'ruler' => true, 'embed' => true, 'saved' => true, 'copy' => false],
        'sound' => ['on' => true, 'volume' => 0.5],
        'music' => ['src' => '', 'volume' => 0.35, 'loop' => true, 'from' => 1, 'to' => 0],
        'autoplay' => ['on' => false, 'seconds' => 6, 'loop' => true],
        'notes' => ['mode' => 'off', 'pen' => true, 'marker' => true, 'shapes' => true, 'text' => true],
        'wheel' => 'turn', 'clickTurn' => 'edges', 'maxZoom' => 4, 'deepLink' => true, 'start' => 1,
        'logo' => ['show' => true],
        'enquiry' => ['enabled' => true, 'whatsapp' => true, 'form' => true],
    ];

    /** Allowed values, so stored settings can be trusted by the viewer. */
    public const CHOICES = [
        'effect' => ['magazine', 'book', 'album', 'notebook', 'slider', 'coverflow', 'cards', 'scroll'],
        'layout' => ['auto', 'single', 'double'], 'direction' => ['ltr', 'rtl'], 'tone' => ['auto', 'light', 'dark'],
        'panel' => ['auto', 'light', 'dark'], 'toolbar' => ['split', 'bottom', 'minimal', 'none'],
        'notes.mode' => ['off', 'private', 'studio', 'shared'],
        'wheel' => ['turn', 'zoom', 'none'], 'clickTurn' => ['edges', 'page'],
        'background.type' => ['color', 'gradient', 'image', 'pattern'], 'background.fit' => ['cover', 'tile'], 'background.pattern' => ['mat', 'dots', 'linen', 'spot'],
    ];
    public const RANGES = ['speed' => [300, 2000], 'shading' => [0, 1.6], 'corners' => [0, 40], 'shadow' => [0, 1.6], 'maxZoom' => [1.5, 8], 'start' => [1, 5000], 'background.angle' => [0, 360], 'background.blur' => [0, 60], 'background.dim' => [0, 0.9], 'sound.volume' => [0, 1], 'music.volume' => [0, 1], 'music.from' => [1, 5000], 'music.to' => [0, 5000], 'autoplay.seconds' => [2, 60]];

    public const FEATURES = [
        'embed' => 'Embed on any website',
        'interactive' => 'Products, video and links on the page',
        'password' => 'Password, or by invitation only',
        'leads' => 'Lead forms and enquiries',
        'analytics' => 'Page by page reading reports',
        'notes' => 'Notes and corrections from readers',
        'download' => 'PDF download and print controls',
        'shelves' => 'Bookshelves',
        'unbranded' => 'Your brand only, ours removed',
        'domain' => 'Your own domain',
        'seo' => 'Search settings, GA4 and Meta Pixel',
        'export' => 'Offline copy for events and tablets',
    ];

    /** Starting plans. The prices are examples to edit under Plans. */
    public const PLANS = [
        ['name' => 'Starter', 'tagline' => 'One brand, a handful of catalogues.', 'monthly' => 49900, 'yearly' => 499000, 'trial_days' => 14, 'highlight' => 0,
            'limits' => ['books' => 5, 'pages' => 100, 'storage' => 1024, 'members' => 1], 'features' => ['embed', 'interactive', 'password', 'download']],
        ['name' => 'Studio', 'tagline' => 'Your name on everything your customers see.', 'monthly' => 149900, 'yearly' => 1499000, 'trial_days' => 14, 'highlight' => 1,
            'limits' => ['books' => 40, 'pages' => 400, 'storage' => 10240, 'members' => 5], 'features' => ['embed', 'interactive', 'password', 'leads', 'analytics', 'notes', 'download', 'shelves', 'unbranded', 'seo']],
        ['name' => 'Brand', 'tagline' => 'Your own domain and no limits on catalogues.', 'monthly' => 399900, 'yearly' => 3999000, 'trial_days' => 14, 'highlight' => 0,
            'limits' => ['books' => null, 'pages' => 1000, 'storage' => 51200, 'members' => 25], 'features' => ['embed', 'interactive', 'password', 'leads', 'analytics', 'notes', 'download', 'shelves', 'unbranded', 'domain', 'seo', 'export']],
    ];

    /** First path segments that can never be a customer handle. */
    public const RESERVED = ['admin', 'api', 'open', 'assets', 'media', 'embed', 'embed.js', 'oembed', 'q', 'report', 'invoice', 'install', 'login', 'logout', 'signup', 'forgot', 'reset', 'confirm', 'invite', 'pricing', 'plans', 'library', 'privacy', 'terms', 'about', 'contact', 'help', 'support', 'blog', 'shelf', 'shelves', 'account', 'billing', 'settings', 'static', 'public', 'storage', 'app', 'www', 'mail', 'cdn', 'sitemap', 'robots', 'favicon', 'index', 'home', 'download', 'demo'];

    /** Website copy, by field. The admin panel lists these under Website. */
    public const CONTENT = [
        'hero_title' => 'The designer’s cut of your catalogue.',
        'hero_text' => 'Upload a PDF. Get a catalogue people can leaf through on any screen, on your own link, with your name on it.',
        'hero_cta' => 'Start with a PDF',
        'hero_second' => 'See the library',
        'parts_title' => 'Everything a printed catalogue does, and the part it never could.',
        'zoom_title' => 'Sharp enough for the small print',
        'zoom_text' => 'Pages are kept at print detail and load only when somebody looks closer. Pinch, scroll or tap to go in.',
        'shop_title' => 'Point at a product, start a conversation',
        'shop_text' => 'Mark products on the page with a price and a code. Readers collect what they like and send the list to your WhatsApp or inbox.',
        'report_title' => 'See which page held them',
        'report_text' => 'Reading time for every page, what was tapped, what was searched for. No cookies, so no banner over your cover.',
        'notes_title' => 'Hand them the red pen',
        'notes_text' => 'Customers and colleagues circle, draw and write on the pages. You see every remark at its place and tick it off.',
        'name_title' => 'Your name on the door',
        'name_text' => 'Use a link here, your own domain, or place the catalogue inside your website with one line of code. Your logo, your colours, nothing of ours.',
        'send_title' => 'Send the PDF. We’ll send back the link.',
        'send_text' => 'Prefer to have it done for you? Message us the file and we set up the catalogue, the products and the embed.',
        'pricing_title' => 'One plan per brand.',
        'pricing_text' => 'Change or stop at any time. Your links keep working while your plan is active.',
        'library_title' => 'The library',
        'library_text' => 'Catalogues on show, at their true relative size.',
        'signup_title' => 'Put your first catalogue online',
        'signup_text' => 'Set up your space, then drop in a PDF.',
        'pending_text' => 'Thanks. We look at every new account ourselves and will email you as soon as yours is ready.',
        'footer_text' => '',
    ];
}
