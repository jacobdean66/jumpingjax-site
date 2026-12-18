using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Windows.Automation;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using System.Text.RegularExpressions;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;
using System.Diagnostics;
using System.Text;

// An attended UI Automation client. There is no listener, shell, global input hook
// or network access outside the signed-in, same-origin WebView.
sealed class Jax : Form {
 const string Origin="https://jumpingjaxllc.com";
 const string Desk=Origin+"/admin/receptionist";
 readonly WebView2 web=new WebView2{Dock=DockStyle.Fill};
 readonly ComboBox windows=new ComboBox{Width=320,DropDownStyle=ComboBoxStyle.DropDownList};
 readonly Button refresh=new Button{Text="Refresh windows",AutoSize=true};
 readonly Button share=new Button{Text="Share selected window",AutoSize=true};
 readonly Button stop=new Button{Text="Stop",AutoSize=true};
 readonly Label status=new Label{AutoSize=true,Margin=new Padding(8,7,0,0)};
 readonly JavaScriptSerializer json=new JavaScriptSerializer();
 Shot current;
 int epoch;
 bool pending;
 sealed class Target {
   public IntPtr handle;public int pid;public string title;
   public override string ToString(){return title;}
 }
 sealed class Entry {
   public AutomationElement node;
   public string label,verb,key;
 }
 sealed class Shot {
   public Target target;
   public string ticket=Guid.NewGuid().ToString();
   public DateTime expiry=DateTime.UtcNow.AddSeconds(90);
   public List<Entry> items=new List<Entry>();
   public string image;
 }
 public sealed class Request {
   public string kind{get;set;}public string ticket{get;set;}public int index{get;set;}public string value{get;set;}
 }
 delegate bool WindowVisitor(IntPtr h,IntPtr data);
 [DllImport("user32.dll")] static extern bool EnumWindows(WindowVisitor visitor,IntPtr data);
 [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h,StringBuilder name,int max);
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out int pid);
 [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h,out WindowBounds rect);
 [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h,IntPtr dc,uint flags);
 [StructLayout(LayoutKind.Sequential)] struct WindowBounds{public int left,top,right,bottom;}
 static readonly Regex Private=new Regex(@"password|passcode|sign.in|log.in|verification code|credential|card number|cvv|secret|access token|api key|command prompt|powershell|terminal|run as administrator|one.time|(?:\d[ ().-]?){7}|@",RegexOptions.IgnoreCase);
 static Target Identify(IntPtr h){
   int pid;GetWindowThreadProcessId(h,out pid);
   if(pid<=0||pid==Process.GetCurrentProcess().Id||!IsWindowVisible(h)||IsIconic(h))return null;
   var name=new StringBuilder(512);GetWindowText(h,name,512);
   if(name.Length==0||Private.IsMatch(name.ToString()))return null;
   using(var process=Process.GetProcessById(pid)){
    if(Regex.IsMatch(process.ProcessName,@"^(cmd|pwsh|powershell.*|WindowsTerminal|conhost|regedit|mmc|taskmgr|credentialui.*|consent|keepass.*|1password|bitwarden|mstsc|runas|explorer|devenv|code)$",RegexOptions.IgnoreCase))return null;
   }
   return new Target{handle=h,pid=pid,title=name.ToString()};
 }
 static void Check(Target t){
   var next=Identify(t.handle);
   if(next==null||next.pid!=t.pid||next.title!=t.title)throw new InvalidOperationException();
 }
 static Entry Describe(AutomationElement node){
   var info=node.Current;
   if(info.IsOffscreen||!info.IsEnabled||info.BoundingRectangle.IsEmpty)return null;
   if(info.IsPassword)throw new InvalidOperationException("Private input");
   var type=info.ControlType;
   var label=Regex.Replace(info.Name??"",@"\s+"," ").Trim();
   if(label.Length>105||Private.IsMatch(label))return null;
   string verb=null,key=info.AutomationId+"|"+info.ClassName;
   object pattern;
   if(type==ControlType.Edit && node.TryGetCurrentPattern(ValuePattern.Pattern,out pattern)){
     var value=((ValuePattern)pattern).Current;
     if(value.IsReadOnly)return null;
     key+="|"+value.Value;verb="fill";if(label=="")label="Text field";
   }else if(type==ControlType.Button||type==ControlType.Hyperlink){
     if(node.TryGetCurrentPattern(InvokePattern.Pattern,out pattern))verb="click";
   }else if(type==ControlType.CheckBox&&node.TryGetCurrentPattern(TogglePattern.Pattern,out pattern)){
     verb="click";label+=" ("+((TogglePattern)pattern).Current.ToggleState+")";
   }else if((type==ControlType.TabItem||type==ControlType.ListItem||type==ControlType.RadioButton)&&node.TryGetCurrentPattern(SelectionItemPattern.Pattern,out pattern))verb="click";
   if(verb==null||label.Length==0)return null;
   return new Entry{node=node,label=label,verb=verb,key=key};
 }
 static Shot Read(Target t){
   Check(t);
   var root=AutomationElement.FromHandle(t.handle);
   var result=new Shot{target=t};
   var cond=new AndCondition(Automation.ControlViewCondition,new PropertyCondition(AutomationElement.IsOffscreenProperty,false));
   var nodes=root.FindAll(TreeScope.Descendants,cond);
   foreach(AutomationElement n in nodes){
     var e=Describe(n);
     if(e!=null&&result.items.Count<100)result.items.Add(e);
   }
   WindowBounds rect;if(!GetWindowRect(t.handle,out rect))throw new InvalidOperationException();
   int width=rect.right-rect.left,height=rect.bottom-rect.top;
   if(width<60||height<50||width>7680||height>4320)throw new InvalidOperationException();
   using(var raw=new Bitmap(width,height)){
     using(var g=Graphics.FromImage(raw)){
       var dc=g.GetHdc();try{if(!PrintWindow(t.handle,dc,2))throw new InvalidOperationException();}finally{g.ReleaseHdc(dc);}
     }
     double scale=Math.Min(1,1440.0/Math.Max(width,height));
     using(var small=new Bitmap(raw,new Size((int)(width*scale),(int)(height*scale))))
     using(var stream=new MemoryStream()){
       small.Save(stream,ImageFormat.Jpeg);
       if(stream.Length>740000)throw new InvalidOperationException();
       result.image="data:image/jpeg;base64,"+Convert.ToBase64String(stream.ToArray());
     }
   }
   Check(t);
   return result;
 }
 static void Apply(Shot s,Entry entry,string value){
   Check(s.target);
   if(s.expiry<DateTime.UtcNow)throw new InvalidOperationException();
   var fresh=Describe(entry.node);
   if(fresh==null||entry.label!=fresh.label||entry.key!=fresh.key||entry.verb!=fresh.verb)throw new InvalidOperationException();
   var root=AutomationElement.FromHandle(s.target.handle);
   var parent=entry.node;
   for(int i=0;i<80&&parent!=null&&!Automation.Compare(parent,root);i++)parent=TreeWalker.ControlViewWalker.GetParent(parent);
   if(parent==null||!Automation.Compare(parent,root))throw new InvalidOperationException();
   var n=entry.node;
   if(entry.verb=="fill")((ValuePattern)n.GetCurrentPattern(ValuePattern.Pattern)).SetValue(value);
   else if(n.Current.ControlType==ControlType.CheckBox)((TogglePattern)n.GetCurrentPattern(TogglePattern.Pattern)).Toggle();
   else if(n.Current.ControlType==ControlType.Button||n.Current.ControlType==ControlType.Hyperlink)((InvokePattern)n.GetCurrentPattern(InvokePattern.Pattern)).Invoke();
   else ((SelectionItemPattern)n.GetCurrentPattern(SelectionItemPattern.Pattern)).Select();
 }
 bool OnDesk(){return web.CoreWebView2!=null && web.Source!=null && web.Source.GetLeftPart(UriPartial.Path)==Desk;}
 void Send(object message){if(OnDesk())web.CoreWebView2.PostWebMessageAsJson(json.Serialize(message));}
 void ResetView(string text="Sharing stopped."){
   epoch++;current=null;status.Text=text;Send(new{kind="stop"});
 }
 void LoadList(){
   ResetView("Choose one visible window. Sign in to Ask Jax below.");
   windows.Items.Clear();EnumWindows((h,d)=>{try{var t=Identify(h);if(t!=null)windows.Items.Add(t);}catch{}return true;},IntPtr.Zero);
 }
 async Task Snapshot(Target t){
   if(t==null||!OnDesk()||pending){status.Text="Choose a window and open Ask Jax first.";return;}
   int marker=++epoch;pending=true;current=null;status.Text="Reading selected window…";
   try{
     var shot=await Task.Run(()=>Read(t));
     if(marker!=epoch||!OnDesk())return;
     current=shot;
     Send(new{kind="snapshot",ticket=shot.ticket,context="Windows window: "+t.title,image=shot.image,controls=shot.items.Select(e=>new{label=e.label,verb=e.verb}).ToArray()});
     status.Text="Preview ready · "+shot.items.Count+" accessible controls. Share again to refresh.";
   }catch{if(marker==epoch)ResetView("Cannot read this window. Check for private inputs or choose another app.");}
   finally{pending=false;}
 }
 async void Receive(object sender,CoreWebView2WebMessageReceivedEventArgs ev){
   try{
     if(!OnDesk()||new Uri(ev.Source).GetLeftPart(UriPartial.Path)!=Desk||ev.WebMessageAsJson.Length>4000)return;
     var r=json.Deserialize<Request>(ev.WebMessageAsJson);
     if(r.kind=="stop"){ResetView();return;}
     var s=current;
     if(r.kind!="apply"||pending||s==null||r.ticket!=s.ticket||s.expiry<DateTime.UtcNow||r.index<1||r.index>s.items.Count)throw new InvalidOperationException();
     current=null;
     int marker=epoch;var e=s.items[r.index-1];var v=r.value??"";
     if(v.Length>400||v.Any(char.IsControl)||Private.IsMatch(v)||(e.verb!="fill"&&v!=""))throw new InvalidOperationException();
     var detail=e.verb=="fill"?"Replace the field with this text?\n"+v:"Activate this control?";
     await Task.Yield(); // Leave the WebView2 callback before starting a modal loop.
     if(marker!=epoch||!OnDesk())return;
     if(MessageBox.Show(this,s.target.title+"\n"+e.label+"\n\n"+detail+"\n\nAllow once and refresh the window preview?","Jax · Confirm one action",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes||marker!=epoch||!OnDesk())throw new InvalidOperationException();
     pending=true;
     try{await Task.Run(()=>Apply(s,e,v));await Task.Delay(750);}finally{pending=false;}
     if(marker==epoch&&OnDesk())await Snapshot(s.target);
   }catch{ResetView("Action cancelled or view changed. Refresh to check the window.");Send(new{kind="error"});}
 }
 Jax(){
   Text="Jumping Jax · Owner computer control";Width=1100;Height=830;
   var strip=new FlowLayoutPanel{Dock=DockStyle.Top,AutoSize=true,Padding=new Padding(6),WrapContents=true};
   strip.Controls.AddRange(new Control[]{windows,refresh,share,stop,status});
   Controls.Add(web);Controls.Add(strip);
   refresh.Click+=(s,e)=>LoadList();stop.Click+=(s,e)=>ResetView();
   windows.SelectedIndexChanged+=(s,e)=>ResetView("Review the selected window before sharing.");
   share.Click+=async(s,e)=>await Snapshot(windows.SelectedItem as Target);
   Shown+=async(s,e)=>{
     try{
       CoreWebView2Environment.SetLoaderDllFolderPath(AppDomain.CurrentDomain.BaseDirectory);
       string data=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"JumpingJax","OwnerWebView");
       await web.EnsureCoreWebView2Async(await CoreWebView2Environment.CreateAsync(null,data));
       var core=web.CoreWebView2;
       core.Settings.AreHostObjectsAllowed=false;
       core.Settings.AreDevToolsEnabled=false;
       core.NavigationStarting+=(o,a)=>{epoch++;current=null;if(!Uri.TryCreate(a.Uri,UriKind.Absolute,out var url)||url.GetLeftPart(UriPartial.Authority)!=Origin)a.Cancel=true;};
       core.NewWindowRequested+=(o,a)=>a.Handled=true;
       core.WebMessageReceived+=Receive;
       core.Navigate(Desk);LoadList();
     }catch{MessageBox.Show("Install Microsoft Edge WebView2 Runtime and extract all files before opening Jax.");Close();}
   };
 }
 [STAThread]static void Main(){Application.EnableVisualStyles();Application.Run(new Jax());}
}
