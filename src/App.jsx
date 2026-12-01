import { useState, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { 
  Mail, 
  Github, 
  FileText, 
  GraduationCap, 
  MapPin, 
  ExternalLink,
  Code,
  BookOpen,
  Layers,
  Moon,
  Sun,
  Cpu,
  Award
} from 'lucide-react';

// --- 导入数据文件 ---
import profileData from './data/profile.json';
import publicationsData from './data/publications.json';
import projectsData from './data/projects.json';
import educationData from './data/education.json';
import industryData from './data/industry.json';
import serviceData from './data/service.json';
import blogs from './data/blogs.json';
import PublicationPreview from './components/PublicationPreview.jsx';

// 使用导入的数据
const profile = {
  ...profileData,
  // 如果 enBio 是数组，合并成字符串
  enBio: Array.isArray(profileData.enBio) 
    ? profileData.enBio.join('\n\n') 
    : profileData.enBio,
  bio: Array.isArray(profileData.bio) 
    ? profileData.bio.join('\n\n') 
    : profileData.bio
};
const publications = publicationsData.filter((publication) => !publication.hidden);
const projects = projectsData;
const education = educationData;
const industry = industryData;
const service = serviceData;


// --- 组件 (Components) ---

const SectionTitle = ({ children }) => (
  <h2 className="text-xl font-semibold text-stone-800 dark:text-stone-200 border-b border-stone-800/10 dark:border-stone-200/20 pb-3 mb-7 mt-12 flex items-center font-sans tracking-tight">
    {children}
  </h2>
);

const SocialLink = ({ href, icon: Icon, label }) => (
  <a 
    href={href} 
    target="_blank" 
    rel="noopener noreferrer"
    className="flex items-center gap-2 text-stone-600 dark:text-stone-400 hover:text-red-800 dark:hover:text-red-400 transition-colors group text-sm font-medium"
  >
    <span className="p-1.5 rounded-md bg-stone-100 dark:bg-stone-800 group-hover:bg-stone-200 dark:group-hover:bg-stone-700 transition-colors">
      <Icon size={16} />
    </span>
    <span>{label}</span>
  </a>
);

const Badge = ({ children }) => (
  <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 border border-stone-200 dark:border-stone-700 mr-2">
    {children}
  </span>
);

// --- 主页面视图 ---

const HomeView = () => {
  return (
    <div className="animate-fade-in">
      {/* Bio Section */}
      <section className="mb-12 grid gap-8 md:grid-cols-[180px_1fr] md:gap-12 items-start">
        <div className="w-full">
          <div className="relative aspect-[4/5] w-full max-w-[180px] mx-auto md:mx-0 bg-stone-200 dark:bg-stone-700 overflow-hidden rounded-xl border border-stone-200 dark:border-stone-700">
            <img 
              src={profile.avatar} 
              alt={profile.enName} 
              className="w-full h-full object-cover"
            />
          </div>
          
          <div className="mt-5 flex flex-col gap-4 items-center">
            <div className="flex flex-row md:flex-col flex-wrap items-center md:items-start justify-center gap-3">
              <SocialLink href={`mailto:${profile.email}`} icon={Mail} label="Email" />
              <SocialLink href={profile.googleScholar} icon={GraduationCap} label="Scholar" />
              <SocialLink href={profile.github} icon={Github} label="GitHub" />
              {/* <SocialLink href={profile.cv} icon={FileText} label="CV" /> */}
            </div>
            <div className="flex items-center text-stone-500 dark:text-stone-400 text-sm">
                <MapPin size={14} className="mr-1" /> {profile.location}
            </div>
          </div>
        </div>

        <div className="min-w-0 pt-1">
          <h1 className="text-[28px] md:text-[34px] font-semibold text-stone-900 dark:text-stone-100 font-sans mb-2 tracking-tight">
            {profile.enName} <span className="text-2xl font-normal text-stone-500 dark:text-stone-400 ml-2">{profile.name}</span>
          </h1>
          <p className="text-base text-stone-600 dark:text-stone-400 font-sans italic mb-6">
            <span className="block">
              {profile.title} @ {profile.university} ({profile.startTerm})
            </span>
            <span className="block mt-1 text-sm not-italic">{profile.affiliation}</span>
          </p>
          
          <div className="prose prose-stone dark:prose-invert max-w-none text-left leading-relaxed text-stone-700 dark:text-stone-300 font-sans">
            <div className="mb-4">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{ a: ({ node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" /> }}
              >
                {profile.enBio}
              </ReactMarkdown>
            </div>
            <div>
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{ a: ({ node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" /> }}
              >
                {profile.bio}
              </ReactMarkdown>
            </div>
          </div>
        </div>
      </section>

      {/* News / Updates could go here */}



      {/* Publications Section */}
      <section id="publications" className="scroll-mt-36 sm:scroll-mt-24">
        <SectionTitle><BookOpen className="mr-2 w-5 h-5" /> Publications & Preprints</SectionTitle>
        <div className="space-y-10">
          {publications.map((pub) => (
            <div key={pub.id} className="flex flex-col sm:flex-row gap-6 group">
              {/* Thumbnail */}
              <div className="sm:w-48 shrink-0">
                <PublicationPreview publication={pub} />
              </div>
              
              {/* Content */}
              <div className="flex-1">
                <h3 className="text-base font-semibold text-stone-900 dark:text-stone-100 leading-tight mb-1 font-sans">
                  {pub.title}
                </h3>
                <p className="text-stone-600 dark:text-stone-400 mb-2 text-sm font-sans">
                  {pub.authors}
                </p>
                <p className="text-sm italic text-stone-500 dark:text-stone-500 mb-3 font-medium">
                  {pub.venue}, {pub.year}
                </p>
                {/* Abstract - visible on larger screens or just truncate */}
                <div className="text-stone-600 dark:text-stone-400 text-sm mb-3 line-clamp-2 leading-relaxed">
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{ a: ({ node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" /> }}
                  >
                    {pub.abstract}
                  </ReactMarkdown>
                </div>
                
                <div className="flex gap-3 text-xs font-semibold uppercase tracking-wide font-sans">
                  {pub.paperLink ? (
                    <a href={pub.paperLink} target="_blank" rel="noopener noreferrer" className="flex items-center text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 transition-colors">
                      <FileText size={12} className="mr-1" /> PDF
                    </a>
                  ) : null}

                  {pub.projectLink ? (
                    <a href={pub.projectLink} target="_blank" rel="noopener noreferrer" className="flex items-center text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 transition-colors">
                      <ExternalLink size={12} className="mr-1" /> Project
                    </a>
                  ) : null}

                  {pub.codeLink ? (
                    <a href={pub.codeLink} target="_blank" rel="noopener noreferrer" className="flex items-center text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 transition-colors">
                      <Code size={12} className="mr-1" /> Code
                    </a>
                  ) : null}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Industry Experience Section */}
        <section id="industry" className="scroll-mt-36 sm:scroll-mt-24">
          <SectionTitle><Cpu className="mr-2 w-5 h-5" /> Industry Experience</SectionTitle>
          <div className="space-y-8">
            {industry.map((exp) => (
              <div key={exp.id} className="flex flex-col sm:flex-row gap-6 items-start sm:items-center">
                <div className="w-20 sm:w-24 shrink-0">
                  <div className="aspect-square w-full bg-transparent rounded-xl overflow-hidden">
                    {exp.logo ? (
                      <img src={exp.logo} alt={exp.company} className="w-full h-full object-contain p-2" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-sm text-stone-500">Logo</div>
                    )}
                  </div>
                </div>

                <div className="flex-1">
                  <h3 className="text-base font-semibold text-stone-900 dark:text-stone-100 leading-tight mb-1 font-sans">
                    {exp.company} {exp.link ? (<a href={exp.link} target="_blank" rel="noopener noreferrer" className="ml-2 text-sm text-stone-500 dark:text-stone-400">↗</a>) : null}
                  </h3>
                  <p className="text-stone-600 dark:text-stone-400 mb-0 text-sm font-sans">
                    {exp.role}
                  </p>
                  <p className="text-sm italic text-stone-500 dark:text-stone-500 mt-1 mb-3 font-medium">
                    {exp.start} {exp.end ? `— ${exp.end}` : ''}
                  </p>
                  {exp.description ? (
                    <div className="text-stone-600 dark:text-stone-400 text-sm leading-relaxed">
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        components={{ a: ({ node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" /> }}
                      >
                        {exp.description}
                      </ReactMarkdown>
                    </div>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </section>

            {/* Education Section */}
      <section id="education" className="scroll-mt-36 sm:scroll-mt-24">
        <SectionTitle><GraduationCap className="mr-2 w-5 h-5" /> Education</SectionTitle>
        <div className="space-y-8">
          {education.map((edu) => (
            <div key={edu.id} className="flex flex-col sm:flex-row gap-6 items-start sm:items-center">
              <div className="w-20 sm:w-24 shrink-0">
                <div className="aspect-square w-full bg-transparent rounded-xl overflow-hidden">
                  {edu.logo ? (
                    <img src={edu.logo} alt={edu.school} className="w-full h-full object-contain p-2" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-sm text-stone-500">Logo</div>
                  )}
                </div>
              </div>

              <div className="flex-1">
                <h3 className="text-base font-semibold text-stone-900 dark:text-stone-100 leading-tight mb-1 font-sans">
                  {edu.school}
                </h3>
                <p className="text-stone-600 dark:text-stone-400 mb-0 text-sm font-sans">
                  {edu.degree} — {edu.major}
                </p>
                <p className="text-sm italic text-stone-500 dark:text-stone-500 mt-1 mb-3 font-medium">
                  {edu.start} {edu.end ? `— ${edu.end}` : ''}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Academic Service Section */}
      <section id="service" className="scroll-mt-36 sm:scroll-mt-24">
        <SectionTitle><Award className="mr-2 w-5 h-5" /> Academic Service</SectionTitle>
        <div className="space-y-6">
          {service.map((category) => (
            <div key={category.id} className="">
              <h3 className="text-base font-semibold text-stone-800 dark:text-stone-200 mb-3 font-sans">
                {category.type}
              </h3>
              <ul className="space-y-2 ml-0">
                {category.items.map((item, idx) => (
                  <li key={idx} className="text-stone-600 dark:text-stone-400 text-sm flex items-start leading-relaxed">
                    <span className="text-red-800 dark:text-red-400 mr-2 mt-1 shrink-0">•</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* Projects Section */}
      {/* <section id="projects">
        <SectionTitle><Layers className="mr-2 w-5 h-5" /> Side Projects</SectionTitle>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {projects.map((proj) => (
            <a 
              key={proj.id} 
              href={proj.link}
              className="block p-6 bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 shadow-sm hover:shadow-md hover:border-stone-300 dark:hover:border-stone-600 transition-all duration-300 rounded-xl group"
            >
              <div className="flex justify-between items-start mb-2">
                <h3 className="font-semibold text-stone-800 dark:text-stone-200 group-hover:text-red-800 dark:group-hover:text-red-400 transition-colors font-sans">
                  {proj.title}
                </h3>
                <ExternalLink size={16} className="text-stone-400 dark:text-stone-500 group-hover:text-red-800 dark:group-hover:text-red-400" />
              </div>
              <p className="text-sm text-stone-600 dark:text-stone-400 mb-4 leading-relaxed">
                {proj.description}
              </p>
              <div className="flex flex-wrap">
                {proj.tags.map(tag => (
                  <Badge key={tag}>{tag}</Badge>
                ))}
              </div>
            </a>
          ))}
        </div>
      </section> */}


    </div>
  );
};

const BlogsView = () => (
  <div className="blog-index">
    <header className="mb-10">
      <p className="text-xs tracking-widest uppercase text-stone-500 dark:text-stone-400 mb-3">Notes & essays</p>
      <h1 className="text-[28px] font-semibold tracking-tight text-stone-900 dark:text-stone-100">Blogs</h1>
      <p className="mt-3 text-stone-600 dark:text-stone-400">Notes on machine learning and robotics.</p>
    </header>
    <div className="divide-y divide-stone-200 dark:divide-stone-800 border-t border-stone-200 dark:border-stone-800">
      {blogs.map((blog) => (
        <article key={blog.id} className="py-7 sm:grid sm:grid-cols-[110px_1fr] sm:gap-8">
          <time dateTime={blog.writtenAt} className="block text-sm text-stone-500 dark:text-stone-400 mb-3 sm:mb-0 sm:pt-1">{blog.writtenAt}</time>
          <div>
            <h2 className="text-lg font-medium leading-snug text-stone-900 dark:text-stone-100">
              <a href={blog.url} className="hover:text-red-800 dark:hover:text-red-400 transition-colors">{blog.title}</a>
            </h2>
            <div className="mt-3 text-sm leading-relaxed text-stone-600 dark:text-stone-400">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{blog.summary}</ReactMarkdown>
            </div>
          </div>
        </article>
      ))}
    </div>
  </div>
);

// --- 主入口 (Main App) ---

const App = () => {
  const isBlogsPage = /^\/blogs\/?$/.test(window.location.pathname);
  const [isDark, setIsDark] = useState(() => {
    // 从 localStorage 读取保存的主题，如果没有则检查系统偏好
    const saved = localStorage.getItem('theme');
    if (saved) return saved === 'dark';
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    // 应用主题到 html 元素
    if (isDark) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  }, [isDark]);

  const toggleTheme = () => {
    setIsDark(!isDark);
  };


  return (
    <div className="min-h-screen flex flex-col bg-white dark:bg-stone-900 text-stone-800 dark:text-stone-200 selection:bg-red-900/20 dark:selection:bg-red-400/20 selection:text-red-900 dark:selection:text-red-400 transition-colors duration-300">
      {/* 顶部导航 - 极简风格 */}
      <nav className="sticky top-0 z-50 bg-white/90 dark:bg-stone-900/90 backdrop-blur-sm border-b border-stone-200/50 dark:border-stone-700/50 supports-[backdrop-filter]:bg-white/50 dark:supports-[backdrop-filter]:bg-stone-900/50 transition-colors duration-300">
        <div className="max-w-4xl mx-auto px-6 py-4 min-h-16 grid grid-cols-[1fr_auto] gap-y-3 items-center sm:flex sm:justify-between">
          <a href="/" className="font-sans font-semibold text-base tracking-tight text-stone-900 dark:text-stone-100">
            {profile.enName}
          </a>
          <div className="contents sm:flex sm:items-center sm:gap-6">
            <div className="col-span-2 row-start-2 flex flex-wrap gap-x-4 sm:gap-x-6 gap-y-2 text-sm font-medium text-stone-500 dark:text-stone-400 font-sans">
                   <a href="/#publications" className="hover:text-stone-900 dark:hover:text-stone-200 transition-colors">Research</a>
                   {/* <a href="#projects" className="hover:text-stone-900 dark:hover:text-stone-200 transition-colors">Projects</a> */}
                   <a href="/#industry" className="hover:text-stone-900 dark:hover:text-stone-200 transition-colors">Industry</a>
                   <a href="/#education" className="hover:text-stone-900 dark:hover:text-stone-200 transition-colors">Education</a>
                   <a href="/#service" className="hover:text-stone-900 dark:hover:text-stone-200 transition-colors">Service</a>
                   <a href="/blogs/" aria-current={isBlogsPage ? 'page' : undefined} className="hover:text-stone-900 dark:hover:text-stone-200 transition-colors">Blogs</a>

            </div>
            {/* 主题切换按钮 */}
            <button
              onClick={toggleTheme}
              className="col-start-2 row-start-1 justify-self-end p-2 rounded-md bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 transition-colors text-stone-600 dark:text-stone-400"
              aria-label="Toggle theme"
            >
              {isDark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>
        </div>
      </nav>

      {/* 主要内容区域 */}
      <main className="w-full flex-1 max-w-4xl mx-auto px-6 py-10 md:py-14">
        {isBlogsPage ? <BlogsView /> : <HomeView />}
      </main>

      {/* 页脚 */}
      <footer className="w-full max-w-4xl mx-auto px-6 py-8 border-t border-stone-200/50 dark:border-stone-700/50 text-center text-stone-400 dark:text-stone-500 text-sm font-sans transition-colors duration-300">
        <p>&copy; {new Date().getFullYear()} {profile.enName}. Built with React & Tailwind.</p>
      </footer>

    </div>
  );
};

export default App;
