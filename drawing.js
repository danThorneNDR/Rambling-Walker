/*Load XML file with the co-coordinate's for a polyline
Constitutional Hill, Aberstwyth as a test*/  
function linetest(){
       
    		try
    		{
   		   
				 
    	 		
    		}
   		 catch (e) {
        window.alert("Unable to load test file.");
        return;
  		  }
  		  
/*Load XML file with the co-coordinate's a pin at
Constitutional Hill as a test*/  
function pintest(){
       
    		try
    		{
   		   
				xmlhttp.open("GET","../xml/pins.xml",false);
				xmlhttp.send();
				xmlDoc=xmlhttp.responseXML;

document.getElementById("long").innerHTML=
xmlDoc.getElementsByTagName("long")[0].childNodes[0].nodeValue;
document.getElementById("lat").innerHTML=
xmlDoc.getElementsByTagName("lat")[0].childNodes[0].nodeValue;
document.getElementById("message").innerHTML=
xmlDoc.getElementsByTagName("message")[0].childNodes[0].nodeValue;
    	 		
    		}
   		 catch (e) {
        window.alert("Unable to load test file.");
        return;
  		  }